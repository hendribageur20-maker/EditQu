import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Loader2,
  Pause,
  Play,
  Scissors,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { analyzeAudioWithAi, createSafeManualTemplate } from '../../services/aiService';
import {
  checkAvailableStorage,
  cleanupProxies,
  exportKeepSegmentsFromOriginal,
  formatBytes,
  formatTimecode,
  isNativeAndroid,
  pickVideoNative,
  prepareProxyAndAudio,
  speakNarration,
  stopNarration,
  synthesizeNarrationToFile,
} from '../../services/videoEngine';
import {
  AiClipRecommendation,
  AspectRatioId,
  CleanupProxiesResult,
  EngineStatus,
  OriginalSegmentExportResult,
  ProxyPrepareResult,
  StorageCheckResult,
  TextStylePresetId,
  TranscriptItem,
  VideoSegment,
  WorkMode,
} from '../../types';
import { SegmentAiPanel } from './SegmentAiPanel';

interface ProxyWorkflowPanelProps {
  engineStatus: EngineStatus;
  onAddProxyToTimeline?: (proxy: ProxyPrepareResult) => void;
}

const ASPECT_RATIOS: AspectRatioId[] = ['9:16', '16:9', '1:1', '4:5'];

export const ProxyWorkflowPanel: React.FC<ProxyWorkflowPanelProps> = ({
  engineStatus,
  onAddProxyToTimeline,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Storage & Proxy States
  const [storageInfo, setStorageInfo] = useState<StorageCheckResult | null>(null);
  const [isCheckingStorage, setIsCheckingStorage] = useState(false);

  const [manualUri, setManualUri] = useState('');
  const [isPreparingProxy, setIsPreparingProxy] = useState(false);
  const [proxyProgress, setProxyProgress] = useState(0);
  const [proxyStepMessage, setProxyStepMessage] = useState('');
  const [proxyData, setProxyData] = useState<ProxyPrepareResult | null>(null);

  // Preview Playback States
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);

  // Langkah C: WorkMode, Aspect Ratio, Segments, AI & TTS
  const [workMode, setWorkMode] = useState<WorkMode>('hybrid');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('9:16');
  const [fastCopy, setFastCopy] = useState(false);

  const [segments, setSegments] = useState<VideoSegment[]>([]);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);

  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [aiRecommendations, setAiRecommendations] = useState<AiClipRecommendation[]>([]);
  const [titleOptions, setTitleOptions] = useState<string[]>([]);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiWarning, setAiWarning] = useState<string | null>(null);

  const [ttsRate, setTtsRate] = useState(1.0);
  const [ttsPitch, setTtsPitch] = useState(1.0);
  const [isSynthesizingTts, setIsSynthesizingTts] = useState(false);

  // Export & Cleanup States
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStepMessage, setExportStepMessage] = useState('');
  const [exportResult, setExportResult] = useState<OriginalSegmentExportResult | null>(null);
  const [cleanupResult, setCleanupResult] = useState<CleanupProxiesResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refreshStorage = async () => {
    setIsCheckingStorage(true);
    try {
      const info = await checkAvailableStorage();
      setStorageInfo(info);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `Gagal mengecek ruang simpan: ${err.message}`
          : 'Gagal mengecek ruang simpan.'
      );
    } finally {
      setIsCheckingStorage(false);
    }
  };

  useEffect(() => {
    refreshStorage();
  }, []);

  const runPrepareProxy = async (uriOrPath: string, displayName?: string, browserFile?: File) => {
    setErrorMessage(null);
    setCleanupResult(null);
    setExportResult(null);
    setAiError(null);
    setAiWarning(null);
    setTranscript([]);
    setAiRecommendations([]);
    setTitleOptions([]);
    setIsPreparingProxy(true);
    setProxyProgress(5);
    setProxyStepMessage('Mengecek ruang penyimpanan...');

    try {
      const storage = await checkAvailableStorage();
      setStorageInfo(storage);
      if (!storage.sufficientForEditing) {
        throw new Error(
          `Ruang penyimpanan hampir penuh (${storage.availableMb} MB tersisa). Kosongkan minimal 150 MB sebelum memproses video.`
        );
      }

      setProxyStepMessage('Menyiapkan proxy 480p & ekstraksi audio...');
      const prepared = await prepareProxyAndAudio(uriOrPath, {
        displayName,
        browserFile,
        onProgress: (pct, msg) => {
          setProxyProgress(pct);
          if (msg) setProxyStepMessage(msg);
        },
      });

      setProxyData(prepared);
      setCurrentSec(0);
      setIsPlaying(false);

      // Jika video tanpa suara (hasAudio == false), utamakan mode Cut & Keep Manual
      if (!prepared.hasAudio) {
        setWorkMode('manual_cut_keep');
      }

      // Inisialisasi segmen awal mencakup seluruh durasi video asli
      const initialSeg: VideoSegment = {
        id: `seg-${Date.now()}`,
        title: prepared.displayName.replace(/\.[^.]+$/, '') || 'Segmen Utama',
        startMs: 0,
        endMs: Math.max(1000, prepared.durationMs),
        decision: 'keep',
        subtitleText: 'Teks Sorotan VideoQu',
        narrationDraft: prepared.hasAudio
          ? ''
          : 'Tulis narasi suara untuk video tanpa suara ini.',
        titleSuggestions: [prepared.displayName.replace(/\.[^.]+$/, '')],
        textStylePreset: 'high_contrast_box',
      };
      setSegments([initialSeg]);
      setSelectedSegmentId(initialSeg.id);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menyiapkan file proxy.'
      );
    } finally {
      setIsPreparingProxy(false);
    }
  };

  const handlePickVideo = async () => {
    setErrorMessage(null);
    if (isNativeAndroid()) {
      try {
        const picked = await pickVideoNative();
        setManualUri(picked.uri);
        await runPrepareProxy(picked.uri, picked.displayName);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memilih video dari galeri.';
        if (!msg.toLowerCase().includes('dibatalkan')) {
          setErrorMessage(msg);
        }
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleTogglePlay = () => {
    const vid = videoRef.current;
    if (!vid || !proxyData) return;
    if (vid.paused) {
      vid.play().catch((e) => {
        setErrorMessage(`Gagal memutar preview proxy: ${e?.message || 'Error pemutaran'}`);
      });
    } else {
      vid.pause();
    }
  };

  const handleSeekProxy = (ms: number) => {
    const vid = videoRef.current;
    const sec = Math.max(0, ms / 1000);
    setCurrentSec(sec);
    if (vid) {
      vid.currentTime = sec;
    }
  };

  // Segment Actions
  const handleAddSegment = () => {
    if (!proxyData) return;
    const cursorMs = Math.min(Math.round(currentSec * 1000), Math.max(0, proxyData.durationMs - 1000));
    const end = Math.min(proxyData.durationMs, cursorMs + 3000);
    const newSeg: VideoSegment = {
      id: `seg-${Date.now()}`,
      title: `Segmen ${segments.length + 1}`,
      startMs: cursorMs,
      endMs: Math.max(cursorMs + 500, end),
      decision: 'keep',
      subtitleText: '',
      narrationDraft: '',
      titleSuggestions: titleOptions.slice(0, 3),
      textStylePreset: 'high_contrast_box',
    };
    setSegments((prev) => [...prev, newSeg]);
    setSelectedSegmentId(newSeg.id);
  };

  const handleToggleDecision = (id: string) => {
    setSegments((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, decision: s.decision === 'keep' ? 'discard' : 'keep' } : s
      )
    );
  };

  const handleUpdateSegment = (id: string, patch: Partial<VideoSegment>) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleSplitSegment = (id: string) => {
    const idx = segments.findIndex((s) => s.id === id);
    if (idx < 0) return;
    const target = segments[idx];
    if (target.endMs - target.startMs < 600) {
      setErrorMessage('Durasi segmen terlalu pendek untuk dipecah (minimal 0.6 detik).');
      return;
    }
    const mid = Math.round((target.startMs + target.endMs) / 2);
    const first: VideoSegment = { ...target, endMs: mid };
    const second: VideoSegment = {
      ...target,
      id: `seg-${Date.now()}`,
      title: `${target.title} (Bag. 2)`,
      startMs: mid,
      ttsAudioPath: null,
      ttsPlayableUrl: null,
    };
    setSegments((prev) => [...prev.slice(0, idx), first, second, ...prev.slice(idx + 1)]);
    setSelectedSegmentId(second.id);
  };

  const handleMergeNextSegment = (id: string) => {
    const idx = segments.findIndex((s) => s.id === id);
    if (idx < 0 || idx >= segments.length - 1) return;
    const current = segments[idx];
    const next = segments[idx + 1];
    const merged: VideoSegment = {
      ...current,
      startMs: Math.min(current.startMs, next.startMs),
      endMs: Math.max(current.endMs, next.endMs),
      subtitleText: [current.subtitleText, next.subtitleText].filter(Boolean).join(' '),
      narrationDraft: [current.narrationDraft, next.narrationDraft].filter(Boolean).join(' '),
    };
    setSegments((prev) => [...prev.slice(0, idx), merged, ...prev.slice(idx + 2)]);
  };

  const handleDeleteSegment = (id: string) => {
    setSegments((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedSegmentId === id) {
        setSelectedSegmentId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  // AI Analysis Actions
  const handleRunAiAnalysis = async () => {
    if (!proxyData) return;
    setAiError(null);
    setAiWarning(null);
    setIsAnalyzingAi(true);
    try {
      const result = await analyzeAudioWithAi({
        audioPlayableUrl: proxyData.audioPlayableUrl,
        hasAudio: proxyData.hasAudio,
        durationMs: proxyData.durationMs,
        videoTitle: proxyData.displayName,
      });
      setTranscript(result.transcript);
      setAiRecommendations(result.recommendedClips);
      setTitleOptions(result.titleOptions);
      if (result.warning) setAiWarning(result.warning);

      // Terapkan preset warna teks rekomendasi AI pada segmen aktif
      if (selectedSegmentId) {
        handleUpdateSegment(selectedSegmentId, {
          textStylePreset: result.textStylePreset,
          titleSuggestions: result.titleOptions,
        });
      }
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Gagal menjalankan analisis AI.'
      );
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  const handleUseSafeTemplate = () => {
    if (!proxyData) return;
    const tpl = createSafeManualTemplate(proxyData.durationMs, proxyData.displayName);
    setTranscript(tpl.transcript);
    setAiRecommendations(tpl.recommendedClips);
    setTitleOptions(tpl.titleOptions);
    setAiWarning(tpl.warning || null);
    setAiError(null);
  };

  const handleApplyRecommendation = (rec: AiClipRecommendation) => {
    const newSeg: VideoSegment = {
      id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: rec.titleHook,
      startMs: rec.startMs,
      endMs: rec.endMs,
      decision: 'keep',
      subtitleText: rec.subtitleText,
      narrationDraft: rec.narrationDraft,
      titleSuggestions: rec.titleSuggestions,
      textStylePreset: 'high_contrast_box',
    };
    setSegments((prev) => [...prev, newSeg]);
    setSelectedSegmentId(newSeg.id);
    handleSeekProxy(rec.startMs);
  };

  const handleApplyAllRecommendations = () => {
    if (aiRecommendations.length === 0) return;
    const mapped: VideoSegment[] = aiRecommendations.map((rec, idx) => ({
      id: `seg-ai-${Date.now()}-${idx}`,
      title: rec.titleHook,
      startMs: rec.startMs,
      endMs: rec.endMs,
      decision: 'keep',
      subtitleText: rec.subtitleText,
      narrationDraft: rec.narrationDraft,
      titleSuggestions: rec.titleSuggestions,
      textStylePreset: 'high_contrast_box',
    }));
    setSegments(mapped);
    setSelectedSegmentId(mapped[0].id);
    handleSeekProxy(mapped[0].startMs);
  };

  // TTS Actions
  const handleSpeakTts = async (text: string) => {
    setErrorMessage(null);
    try {
      await speakNarration(text, ttsRate, ttsPitch);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memutar suara TTS.');
    }
  };

  const handleStopTts = async () => {
    try {
      await stopNarration();
    } catch {
      // Abaikan jika sudah berhenti
    }
  };

  const handleSynthesizeTts = async (segmentId: string, text: string) => {
    setErrorMessage(null);
    setIsSynthesizingTts(true);
    try {
      const res = await synthesizeNarrationToFile(text, ttsRate, ttsPitch);
      handleUpdateSegment(segmentId, {
        ttsAudioPath: res.audioFilePath || `browser-tts://${res.fileName}`,
        ttsPlayableUrl: res.playableUrl,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal membuat file audio narasi TTS.'
      );
    } finally {
      setIsSynthesizingTts(false);
    }
  };

  // Batch Export Keep Segments from Original
  const keepSegments = useMemo(
    () => segments.filter((s) => s.decision === 'keep' && s.endMs > s.startMs),
    [segments]
  );

  const totalKeepDurationSec = useMemo(
    () => keepSegments.reduce((acc, s) => acc + (s.endMs - s.startMs) / 1000, 0),
    [keepSegments]
  );

  const handleExportKeepSegments = async () => {
    if (!proxyData || keepSegments.length === 0) return;
    setErrorMessage(null);
    setExportResult(null);
    setIsExporting(true);
    setExportProgress(5);
    setExportStepMessage(
      `Mengekspor ${keepSegments.length} segmen Keep langsung dari video asli...`
    );

    try {
      const res = await exportKeepSegmentsFromOriginal(
        {
          originalUri: proxyData.originalUri,
          segments: keepSegments,
          aspectRatio,
          fastCopy,
        },
        {
          onProgress: (pct, msg) => {
            setExportProgress(pct);
            if (msg) setExportStepMessage(msg);
          },
        }
      );
      setExportResult(res);
      refreshStorage();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Gagal mengekspor segmen Keep dari video asli.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleCleanupProxies = async () => {
    setErrorMessage(null);
    try {
      const pathsToClean: string[] = [];
      if (proxyData?.proxyFilePath) pathsToClean.push(proxyData.proxyFilePath);
      if (proxyData?.audioFilePath) pathsToClean.push(proxyData.audioFilePath);
      for (const seg of segments) {
        if (seg.ttsAudioPath) pathsToClean.push(seg.ttsAudioPath);
      }

      const res = await cleanupProxies(pathsToClean);
      setCleanupResult(res);
      setProxyData(null);
      setSegments([]);
      setSelectedSegmentId(null);
      setTranscript([]);
      setAiRecommendations([]);
      setIsPlaying(false);
      setCurrentSec(0);
      refreshStorage();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal membersihkan file sementara.'
      );
    }
  };

  // Active segment matching current playhead (or selected segment) for live subtitle preset preview
  const activeOverlaySegment = useMemo(() => {
    const currentMs = currentSec * 1000;
    return (
      segments.find((s) => currentMs >= s.startMs && currentMs <= s.endMs) ||
      segments.find((s) => s.id === selectedSegmentId) ||
      null
    );
  }, [segments, currentSec, selectedSegmentId]);

  const renderPresetOverlayStyle = (preset: TextStylePresetId) => {
    switch (preset) {
      case 'high_contrast_box':
        return 'bg-zinc-950/90 text-amber-300 border border-amber-400/50 px-3.5 py-1.5 rounded-lg shadow-lg';
      case 'keyword_highlight':
        return 'bg-amber-400 text-zinc-950 px-3 py-1 rounded-md shadow-md tracking-tight';
      case 'clean_minimal':
      default:
        return 'text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] px-3 py-1';
    }
  };

  const durationSec = proxyData ? Math.max(0.5, proxyData.durationMs / 1000) : 0;

  const previewFrameClass = (() => {
    switch (aspectRatio) {
      case '9:16':
        return 'aspect-[9/16] max-h-[340px] w-auto';
      case '1:1':
        return 'aspect-square max-h-[320px] w-auto';
      case '4:5':
        return 'aspect-[4/5] max-h-[330px] w-auto';
      case '16:9':
      default:
        return 'aspect-video w-full max-w-[660px] max-h-[340px]';
    }
  })();

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-zinc-950 p-4 lg:p-6">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Storage, Video Picker, Proxy Player, and Batch Export */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Studio Proxy & Video Asli
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Mesin: {engineStatus.engineLabel}
                </p>
              </div>

              <button
                type="button"
                onClick={handlePickVideo}
                disabled={isPreparingProxy}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                <span>{isPreparingProxy ? 'Memproses...' : 'Pilih Video Asli'}</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    runPrepareProxy(file.name, file.name, file);
                    e.target.value = '';
                  }
                }}
              />
            </div>

            {isNativeAndroid() && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={manualUri}
                  onChange={(e) => setManualUri(e.target.value)}
                  placeholder="Atau tempel content:// / path file video asli..."
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:border-amber-500 outline-none"
                />
                <button
                  type="button"
                  disabled={!manualUri.trim() || isPreparingProxy}
                  onClick={() => runPrepareProxy(manualUri.trim())}
                  className="min-h-[40px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100 whitespace-nowrap cursor-pointer"
                >
                  Proses URI
                </button>
              </div>
            )}

            <div className="pt-2.5 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-zinc-300">
                <HardDrive className="w-4 h-4 text-zinc-400 shrink-0" />
                <span>Ruang Tersisa:</span>
                <span className="font-timecode font-semibold text-white tabular-nums">
                  {storageInfo ? `${storageInfo.availableMb.toLocaleString('id-ID')} MB` : '...'}
                </span>
                {storageInfo && (
                  <span
                    className={
                      storageInfo.sufficientForEditing ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    · {storageInfo.sufficientForEditing ? 'Aman' : 'Rendah'}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={refreshStorage}
                disabled={isCheckingStorage}
                className="min-h-[34px] px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300 text-xs cursor-pointer"
              >
                {isCheckingStorage ? 'Mengecek...' : 'Cek Ulang'}
              </button>
            </div>

            {isPreparingProxy && (
              <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-200 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                    {proxyStepMessage || 'Menyiapkan file proxy...'}
                  </span>
                  <span className="font-timecode text-amber-400 tabular-nums">
                    {proxyProgress}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-950 overflow-hidden border border-zinc-800">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{ width: `${proxyProgress}%` }}
                  />
                </div>
              </div>
            )}

            {proxyData && (
              <div className="pt-2.5 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {proxyData.hasAudio ? (
                    <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-zinc-500 shrink-0" />
                  )}
                  <span className="font-semibold text-zinc-100 truncate max-w-[180px]">
                    {proxyData.displayName}
                  </span>
                  <span className="text-zinc-400 font-timecode tabular-nums">
                    {proxyData.width}x{proxyData.height} ·{' '}
                    {proxyData.hasAudio ? 'Audio Ada' : 'Silent'}
                  </span>
                </div>

                {onAddProxyToTimeline && (
                  <button
                    type="button"
                    onClick={() => onAddProxyToTimeline(proxyData)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer"
                  >
                    Buka di Timeline
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Proxy Video Player + Live Text Style Preset Overlay */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-center bg-black rounded-xl border border-zinc-800 min-h-[240px] p-3 overflow-hidden">
              {proxyData ? (
                <div
                  className={`relative bg-black rounded-lg overflow-hidden flex items-center justify-center ${previewFrameClass}`}
                >
                  <video
                    ref={videoRef}
                    src={proxyData.proxyPlayableUrl}
                    playsInline
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={() => {
                      if (videoRef.current) setCurrentSec(videoRef.current.currentTime);
                    }}
                    className="w-full h-full object-cover"
                  />

                  {activeOverlaySegment && activeOverlaySegment.subtitleText.trim() && (
                    <div className="pointer-events-none absolute bottom-5 inset-x-3 flex justify-center">
                      <span
                        className={`text-center text-xs sm:text-sm font-bold leading-snug max-w-[92%] ${renderPresetOverlayStyle(
                          activeOverlaySegment.textStylePreset
                        )}`}
                      >
                        {activeOverlaySegment.subtitleText}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center py-8 px-4 text-zinc-500">
                  <Film className="w-9 h-9 mb-2 text-zinc-600" />
                  <p className="text-sm font-medium text-zinc-300">
                    Preview Video Proxy (480p)
                  </p>
                  <p className="text-xs text-zinc-500 mt-1 max-w-sm">
                    Pilih video asli untuk memulai alur proxy, analisis AI, segmen Keep/Discard,
                    dan pengisian suara TTS.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  disabled={!proxyData}
                  className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? 'Jeda' : 'Putar Proxy'}</span>
                </button>
                <div className="font-timecode text-xs text-zinc-300 tabular-nums">
                  <span className="text-amber-400 font-semibold">{formatTimecode(currentSec)}</span>
                  <span className="text-zinc-600 mx-1">/</span>
                  <span>{formatTimecode(durationSec)}</span>
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
                {ASPECT_RATIOS.map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-timecode font-semibold cursor-pointer ${
                      aspectRatio === ratio
                        ? 'bg-zinc-800 text-amber-400'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Batch Export Keep Segments & Cache Cleanup */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-white">
                Ekspor Batch Segmen Keep dari Video Asli
              </span>
              <span className="font-timecode text-amber-400 tabular-nums">
                {keepSegments.length} segmen · {totalKeepDurationSec.toFixed(1)}d
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFastCopy(true)}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-left border cursor-pointer ${
                  fastCopy
                    ? 'bg-zinc-800 border-amber-500 text-white'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <div className="text-xs font-semibold">Fast Copy</div>
                <div className="text-[11px] text-zinc-400">Tanpa re-encode (1 segmen)</div>
              </button>
              <button
                type="button"
                onClick={() => setFastCopy(false)}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-left border cursor-pointer ${
                  !fastCopy
                    ? 'bg-zinc-800 border-amber-500 text-white'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <div className="text-xs font-semibold">Sesuaikan Rasio ({aspectRatio})</div>
                <div className="text-[11px] text-zinc-400">Gabung semua segmen Keep</div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!proxyData || keepSegments.length === 0 || isExporting}
                onClick={handleExportKeepSegments}
                className="min-h-[46px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Scissors className="w-4 h-4" />
                )}
                <span>
                  {isExporting
                    ? 'Mengekspor Asli...'
                    : 'Export Segmen Keep dari Video Asli'}
                </span>
              </button>

              <button
                type="button"
                disabled={isPreparingProxy || isExporting}
                onClick={handleCleanupProxies}
                className="min-h-[46px] px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>Bersihkan Proxy & Cache TTS</span>
              </button>
            </div>

            {isExporting && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300">{exportStepMessage}</span>
                  <span className="font-timecode text-amber-400 tabular-nums">
                    {exportProgress}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-950 overflow-hidden border border-zinc-800">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800/70 flex items-start gap-2 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="break-words min-w-0">{errorMessage}</div>
              </div>
            )}

            {cleanupResult && (
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300">
                Cache dibersihkan: {cleanupResult.deletedCount} file sementara dihapus (
                {formatBytes(cleanupResult.freedBytes)}).
              </div>
            )}

            {exportResult && (
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2.5">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs min-w-0 space-y-0.5">
                    <div className="font-semibold text-white">Ekspor Video Asli Selesai</div>
                    <div className="font-timecode text-zinc-400 tabular-nums">
                      {formatBytes(exportResult.sizeBytes)} ·{' '}
                      {(exportResult.durationMs / 1000).toFixed(1)}d · {exportResult.modeUsed}
                    </div>
                    <div className="text-[11px] font-timecode text-zinc-500 break-all">
                      {exportResult.outputPath || exportResult.outputUri}
                    </div>
                  </div>
                </div>
                {exportResult.playableUrl && (
                  <video
                    src={exportResult.playableUrl}
                    controls
                    className="w-full rounded-lg bg-black max-h-40 border border-zinc-800"
                  />
                )}
                {exportResult.playableUrl && !isNativeAndroid() && (
                  <a
                    href={exportResult.playableUrl}
                    download={exportResult.fileName}
                    className="w-full min-h-[40px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh Hasil Ekspor</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Mode Kerja, Keep/Discard Segments, AI & Transcript, TTS */}
        <div className="lg:col-span-6">
          <SegmentAiPanel
            proxyData={proxyData}
            workMode={workMode}
            onChangeWorkMode={setWorkMode}
            segments={segments}
            selectedSegmentId={selectedSegmentId}
            onSelectSegment={setSelectedSegmentId}
            onAddSegment={handleAddSegment}
            onToggleDecision={handleToggleDecision}
            onUpdateSegment={handleUpdateSegment}
            onSplitSegment={handleSplitSegment}
            onMergeNextSegment={handleMergeNextSegment}
            onDeleteSegment={handleDeleteSegment}
            transcript={transcript}
            aiRecommendations={aiRecommendations}
            titleOptions={titleOptions}
            isAnalyzingAi={isAnalyzingAi}
            aiError={aiError}
            aiWarning={aiWarning}
            onRunAiAnalysis={handleRunAiAnalysis}
            onUseSafeTemplate={handleUseSafeTemplate}
            onApplyRecommendation={handleApplyRecommendation}
            onApplyAllRecommendations={handleApplyAllRecommendations}
            onSeekProxy={handleSeekProxy}
            ttsRate={ttsRate}
            ttsPitch={ttsPitch}
            onChangeTtsRate={setTtsRate}
            onChangeTtsPitch={setTtsPitch}
            isSynthesizingTts={isSynthesizingTts}
            onSpeakTts={handleSpeakTts}
            onStopTts={handleStopTts}
            onSynthesizeTts={handleSynthesizeTts}
          />
        </div>
      </div>
    </div>
  );
};
