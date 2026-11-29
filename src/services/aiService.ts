import {
  AiAnalysisResult,
  AiClipRecommendation,
  TextStylePresetId,
  TranscriptItem,
} from '../types';

export const TEXT_STYLE_PRESETS: Array<{
  id: TextStylePresetId;
  label: string;
  description: string;
}> = [
  {
    id: 'high_contrast_box',
    label: 'Kotak Kontras Tinggi',
    description: 'Teks kuning amber di atas latar gelap pekat agar terbaca di segala kondisi cahaya.',
  },
  {
    id: 'keyword_highlight',
    label: 'Sorot Kata Kunci',
    description: 'Huruf tebal putih dengan aksen garis bawah/sorotan amber untuk Shorts & Reels.',
  },
  {
    id: 'clean_minimal',
    label: 'Minimalis Bersih',
    description: 'Tipografi putih bersih dengan bayangan halus tanpa kotak latar.',
  },
];

function normalizePreset(raw: unknown): TextStylePresetId {
  if (raw === 'high_contrast_box' || raw === 'keyword_highlight' || raw === 'clean_minimal') {
    return raw;
  }
  return 'high_contrast_box';
}

export function sanitizeAiResponse(raw: unknown, maxDurationMs: number): AiAnalysisResult {
  const safeMax = Math.max(1000, maxDurationMs);
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const rawTranscript = Array.isArray(obj.transcript) ? obj.transcript : [];
  const transcript: TranscriptItem[] = rawTranscript
    .map((item) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const startMs = Math.max(0, Math.min(safeMax - 200, Number(rec.startMs) || 0));
      const endMs = Math.max(startMs + 200, Math.min(safeMax, Number(rec.endMs) || startMs + 1500));
      const text = typeof rec.text === 'string' ? rec.text.trim() : '';
      return { startMs, endMs, text };
    })
    .filter((t) => t.text.length > 0);

  const rawClips = Array.isArray(obj.recommendedClips) ? obj.recommendedClips : [];
  const recommendedClips: AiClipRecommendation[] = rawClips
    .map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const startMs = Math.max(0, Math.min(safeMax - 500, Number(rec.startMs) || 0));
      const endMs = Math.max(startMs + 500, Math.min(safeMax, Number(rec.endMs) || safeMax));
      const titleHook =
        typeof rec.titleHook === 'string' && rec.titleHook.trim()
          ? rec.titleHook.trim()
          : `Sorotan Klip ${idx + 1}`;
      const summary =
        typeof rec.summary === 'string' && rec.summary.trim()
          ? rec.summary.trim()
          : 'Momen utama pilihan AI.';
      const narrationDraft =
        typeof rec.narrationDraft === 'string' ? rec.narrationDraft.trim() : '';
      const subtitleText =
        typeof rec.subtitleText === 'string' && rec.subtitleText.trim()
          ? rec.subtitleText.trim()
          : titleHook;
      const titleSuggestions = Array.isArray(rec.titleSuggestions)
        ? rec.titleSuggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [titleHook];

      return {
        id: `ai-clip-${Date.now()}-${idx}`,
        titleHook,
        summary,
        startMs,
        endMs,
        narrationDraft,
        subtitleText,
        titleSuggestions,
      };
    })
    .filter((c) => c.endMs > c.startMs);

  const rawTitles = Array.isArray(obj.titleOptions) ? obj.titleOptions : [];
  const titleOptions = rawTitles
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map((t) => t.trim());

  let warning: string | undefined;
  if (recommendedClips.length === 0) {
    recommendedClips.push({
      id: `ai-clip-fallback-${Date.now()}`,
      titleHook: 'Potongan Utama Video',
      summary: 'Format klip dari AI belum lengkap, menampilkan seluruh rentang video.',
      startMs: 0,
      endMs: safeMax,
      narrationDraft: 'Simak momen terbaik dari video ini sampai selesai.',
      subtitleText: 'Simak momen terbaik video ini',
      titleSuggestions: ['Momen Terbaik Hari Ini', 'Wajib Tonton Sampai Akhir'],
    });
    warning = 'Sebagian format rekomendasi AI tidak lengkap, dilengkapi dengan segmen aman.';
  }

  return {
    transcript,
    recommendedClips,
    titleOptions:
      titleOptions.length > 0
        ? titleOptions
        : ['Momen Terbaik Hari Ini', 'Highlight Singkat & Padat', 'Cerita di Balik Layar'],
    textStylePreset: normalizePreset(obj.textStylePreset),
    warning,
  };
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca data audio untuk dikirim ke AI.'));
    reader.readAsDataURL(blob);
  });
}

export async function analyzeAudioWithAi(params: {
  audioPlayableUrl: string | null;
  hasAudio: boolean;
  durationMs: number;
  videoTitle: string;
}): Promise<AiAnalysisResult> {
  let audioBase64 = '';
  let mimeType = 'audio/mp4';

  if (params.hasAudio && params.audioPlayableUrl) {
    const res = await fetch(params.audioPlayableUrl);
    if (!res.ok) {
      throw new Error(`Gagal membaca file audio cache (${res.status}).`);
    }
    const blob = await res.blob();
    if (blob.size > 16 * 1024 * 1024) {
      throw new Error('Ukuran file audio terlalu besar (>16 MB) untuk dikirim ke analisis AI.');
    }
    mimeType = blob.type || 'audio/mp4';
    audioBase64 = await blobToBase64(blob);
  }

  const apiBase = import.meta.env.VITE_API_BASE_URL || '';
  const response = await fetch(`${apiBase}/api/ai/analyze-audio`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64: audioBase64 || undefined,
      mimeType,
      durationMs: params.durationMs,
      videoTitle: params.videoTitle,
      hasAudio: params.hasAudio,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof payload.error === 'string' && payload.error
        ? payload.error
        : `Server AI mengembalikan status ${response.status}.`
    );
  }

  return sanitizeAiResponse(payload, params.durationMs);
}

export function createSafeManualTemplate(
  durationMs: number,
  videoTitle: string
): AiAnalysisResult {
  const safeMax = Math.max(1000, durationMs);
  const mid = Math.round(safeMax / 2);
  const cleanName = videoTitle.replace(/\.[^.]+$/, '') || 'Video Anda';

  return {
    transcript: [],
    recommendedClips: [
      {
        id: `tpl-open-${Date.now()}`,
        titleHook: `Pembuka: ${cleanName}`,
        summary: 'Bagian awal untuk pengenalan visual.',
        startMs: 0,
        endMs: Math.max(500, mid),
        narrationDraft: `Selamat datang di ${cleanName}, berikut cuplikan bagian pembuka.`,
        subtitleText: cleanName,
        titleSuggestions: [cleanName, `Highlight ${cleanName}`],
      },
      {
        id: `tpl-main-${Date.now() + 1}`,
        titleHook: 'Bagian Inti & Penutup',
        summary: 'Bagian kedua dengan fokus klimaks video.',
        startMs: Math.min(safeMax - 500, mid),
        endMs: safeMax,
        narrationDraft: 'Bagian utama ini menampilkan detail terpenting hingga akhir.',
        subtitleText: 'Detail Terpenting',
        titleSuggestions: ['Bagian Terpenting', 'Cuplikan Penutup'],
      },
    ],
    titleOptions: [cleanName, `Cerita Singkat ${cleanName}`, 'Momen Pilihan'],
    textStylePreset: 'high_contrast_box',
    warning: 'Menggunakan template struktur segmen manual (tanpa panggilan AI).',
  };
}
