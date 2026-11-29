import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di environment server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'videoqu-server' });
  });

  app.post('/api/ai/analyze-audio', async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType = 'audio/mp4',
        durationMs = 15000,
        videoTitle = 'Video Tanpa Judul',
        hasAudio = true,
      } = req.body ?? {};

      const safeDurationMs = Math.max(1000, Number(durationMs) || 15000);
      const ai = getGeminiClient();

      let rawTranscriptText = '';
      if (hasAudio && typeof audioBase64 === 'string' && audioBase64.length > 0) {
        try {
          const transcribeRes = await ai.models.generateContent({
            model: 'gemini-3.5-transcribe',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: String(mimeType),
                    data: audioBase64,
                  },
                },
                {
                  text: 'Transkripsikan seluruh ucapan dalam audio ini secara akurat dalam bahasa aslinya (Indonesia atau Inggris) lengkap dengan perkiraan tanda waktu per kalimat.',
                },
              ],
            },
          });
          rawTranscriptText = (transcribeRes.text ?? '').trim();
        } catch (transcribeErr) {
          console.warn('Transcription step warning:', transcribeErr);
        }
      }

      const analysisPrompt = hasAudio
        ? `Analisis video berjudul "${videoTitle}" dengan total durasi ${safeDurationMs} milidetik.
${rawTranscriptText ? `Hasil transkrip audio:\n${rawTranscriptText}\n` : ''}
Buat rencana editing Shorts/Reels berbahasa Indonesia dalam format JSON:
1. transcript: pecah ucapan menjadi segmen bertimestamp (startMs >= 0, endMs <= ${safeDurationMs}).
2. recommendedClips: 2 hingga 4 rekomendasi potongan klip terbaik berdurasi wajar di dalam 0..${safeDurationMs} ms, lengkap dengan titleHook, summary singkat, narrationDraft (naskah voice-over singkat), subtitleText, dan titleSuggestions (2-3 opsi judul).
3. titleOptions: 4 opsi judul menarik untuk video.
4. textStylePreset: pilih tepat satu dari "high_contrast_box", "keyword_highlight", atau "clean_minimal" berdasarkan keterbacaan visual.`
        : `Video berjudul "${videoTitle}" tidak memiliki audio track (silent) dengan durasi ${safeDurationMs} ms.
Buat rencana segmen Cut & Keep + draf narasi TTS berbahasa Indonesia dalam format JSON:
1. transcript: kosongkan array [].
2. recommendedClips: 2 hingga 3 segmen pembuka/inti/penutup di dalam 0..${safeDurationMs} ms dengan titleHook, summary, narrationDraft untuk dibacakan TTS, subtitleText, dan titleSuggestions.
3. titleOptions: 4 opsi judul menarik.
4. textStylePreset: pilih tepat satu dari "high_contrast_box", "keyword_highlight", atau "clean_minimal".`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasAudio && typeof audioBase64 === 'string' && audioBase64.length > 0) {
        parts.push({
          inlineData: {
            mimeType: String(mimeType),
            data: audioBase64,
          },
        });
      }
      parts.push({ text: analysisPrompt });

      const aiResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'Kamu adalah asisten editor video profesional untuk VideoQu. Selalu hasilkan timestamp startMs dan endMs yang valid di dalam durasi video serta JSON sesuai skema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              transcript: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    startMs: { type: Type.INTEGER },
                    endMs: { type: Type.INTEGER },
                    text: { type: Type.STRING },
                  },
                  required: ['startMs', 'endMs', 'text'],
                },
              },
              recommendedClips: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    titleHook: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    startMs: { type: Type.INTEGER },
                    endMs: { type: Type.INTEGER },
                    narrationDraft: { type: Type.STRING },
                    subtitleText: { type: Type.STRING },
                    titleSuggestions: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: [
                    'titleHook',
                    'summary',
                    'startMs',
                    'endMs',
                    'narrationDraft',
                    'subtitleText',
                  ],
                },
              },
              titleOptions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              textStylePreset: {
                type: Type.STRING,
                description: 'Must be one of: high_contrast_box, keyword_highlight, clean_minimal',
              },
            },
            required: ['transcript', 'recommendedClips', 'titleOptions', 'textStylePreset'],
          },
        },
      });

      const jsonText = (aiResponse.text ?? '{}').trim();
      const parsed = JSON.parse(jsonText);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gagal menganalisis audio dengan Gemini AI.';
      console.error('/api/ai/analyze-audio error:', error);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VideoQu server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
