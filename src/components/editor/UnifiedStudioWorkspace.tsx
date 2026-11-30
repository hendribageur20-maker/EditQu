import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Download,
  Film,
  FolderPlus,
  Frame,
  Gauge,
  HardDrive,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Square,
  Trash2,
  Type,
  Volume2,
  Wand2,
  X,
  ZoomIn,
} from 'lucide-react';
import { analyzeAudioWithAi, createSafeManualTemplate } from '../../services/aiService';
import {
  checkAvailableStorage,
  cleanupProxies,
  exportMergedKeepSegments,
  formatBytes,
  formatTimecode,
  isNativeAndroid,
  pickVideoNative,
  prepareProxyAndAudio,
  setOrientationMode,
  speakNarration,
  stopNarration,
  synthesizeNarrationToFile,
} from '../../services/videoEngine';
import {
  AiClipRecommendation,
  AspectRatioId,
  CleanupProxiesResult,
  ClipSource,
  FinalExportConfig,
  OriginalSegmentExportResult,
  StorageCheckResult,
  TextStylePresetId,
  TranscriptItem,
  VideoSegment,
  WorkMode,
} from '../../types';
import { StudioToolId, StudioToolSheets } from './StudioToolSheets';

const ASPECT_RATIOS: AspectRatioId[] = ['9:16', '16:9', '1:1', '4:5'];

const DOCK_TOOLS: Array<{
  id: Exclude<StudioToolId, 'storage'>;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'clips', label: 'Multi-Video', shortLabel: 'Klip', icon: Layers },
  { id: 'trim', label: 'Segmen & Potong', shortLabel: 'Potong', icon: Scissors },
  { id: 'speed', label: 'Kecepatan', shortLabel: 'Laju', icon: Gauge },
  { id: 'zoom', label: 'Zoom', shortLabel: 'Zoom', icon: ZoomIn },
  { id: 'transition', label: 'Transisi', shortLabel: 'Transisi', icon: ArrowRightLeft },
  { id: 'text', label: 'Teks & Warna', shortLabel: 'Teks', icon: Type },
  { id: 'ai', label: 'AI & Transkrip', shortLabel: 'AI', icon: Wand2 },
  { id: 'tts', label: 'Narasi TTS', shortLabel: 'Suara', icon: Volume2 },
  { id: 'export_cfg', label: 'Setelan Ekspor', shortLabel: 'Setel', icon: SlidersHorizontal },
];

function useIsLandscape(): boolean {
  const getLandscape = () => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth > window.innerHeight;
  };
  const [isLandscape, setIsLandscape] = useState<boolean>(getLandscape);

  useEffect(() => {
    const update = () => setIsLandscape(getLandscape());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return isLandscape;
}

export const UnifiedStudioWorkspace: React.FC = () => {
  const isLandscape = useIsLandscape();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [activeTool, setActiveTool] = useState<StudioToolId | null>(null);
  const [orientationPref, setOrientationPref] = useState<'sensor' | 'portrait' | 'landscape'>(
    'sensor'
  );

  // Storage & Multi-Video
  const [storageInfo, setStorageInfo] = useState<StorageCheckResult | null>(null);
  const [isCheckingStorage, setIsCheckingStorage] = useState(false);

  const [manualUri, setManualUri] = useState('');
  const [isPreparingProxy, setIsPreparingProxy] = useState(false);
  const [proxyProgress, setProxyProgress] = useState(0);
  const [proxyStepMessage, setProxyStepMessage] = useState('');

  const [clipSources, setClipSources] = useState<ClipSource[]>([]);
  const [clipsOrder, setClipsOrder] = useState<string[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  // Playback
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);

  // WorkMode, Export Config, Segments, AI & TTS
  const [workMode, setWorkMode] = useState<WorkMode>('hybrid');
  const [finalExportConfig, setFinalExportConfig] = useState<FinalExportConfig>({
    aspectRatio: '9:16',
    resolution: '1080p',
    mergeKeepSegments: true,
    fastCopy: false,
  });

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

  // Export & Feedback
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStepMessage, setExportStepMessage] = useState('');
  const [exportResult, setExportResult] = useState<OriginalSegmentExportResult | null>(null);
  const [cleanupResult, setCleanupResult] = useState<CleanupProxiesResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeClip = useMemo(
    () => clipSources.find((c) => c.id === activeClipId) || clipSources[0] || null,
    [clipSources, activeClipId]
  );

  const selectedSegment = useMemo(
    () => segments.find((s) => s.id === selectedSegmentId) || null,
    [segments, selectedSegmentId]
  );

  const selectedClipSource = useMemo(
    () =>
      selectedSegment
        ? clipSources.find((c) => c.id === selectedSegment.clipSourceId) || activeClip
        : activeClip,
    [selectedSegment, clipSources, activeClip]
  );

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
    setOrientationMode('sensor').catch(() => {});
  }, []);

  const handleCycleOrientationPref = async () => {
    const order: Array<'sensor' | 'portrait' | 'landscape'> = [
      'sensor',
      'portrait',
      'landscape',
    ];
    const next = order[(order.indexOf(orientationPref) + 1) % order.length];
    setOrientationPref(next);
    try {
      await setOrientationMode(next);
    } catch {
      // Abaikan di mode browser
    }
  };

  const handleCycleAspectRatio = () => {
    const idx = ASPECT_RATIOS.indexOf(finalExportConfig.aspectRatio);
    const next = ASPECT_RATIOS[(idx + 1) % ASPECT_RATIOS.length];
    setFinalExportConfig((prev) => ({ ...prev, aspectRatio: next }));
  };

  const runPrepareProxy = async (uriOrPath: string, displayName?: string, browserFile?: File) => {
    setErrorMessage(null);
    setCleanupResult(null);
    setExportResult(null);
    setAiError(null);
    setAiWarning(null);
    setIsPreparingProxy(true);
    setProxyProgress(5);
    setProxyStepMessage('Mengecek ruang...');

    try {
      const storage = await checkAvailableStorage();
      setStorageInfo(storage);
      if (!storage.sufficientForEditing) {
        throw new Error(
          `Ruang penyimpanan rendah (${storage.availableMb} MB tersisa). Kosongkan minimal 150 MB.`
        );
      }

      const prepared = await prepareProxyAndAudio(uriOrPath, {
        displayName,
        browserFile,
        onProgress: (pct, msg) => {
          setProxyProgress(pct);
          if (msg) setProxyStepMessage(msg);
        },
      });

      const clipId = `clip-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const cleanLabel =
        prepared.displayName.replace(/\.[^.]+$/, '') || `Klip ${clipSources.length + 1}`;

      const newClip: ClipSource = {
        id: clipId,
        uriOrPath: prepared.originalUri,
        proxyPath: prepared.proxyFilePath,
        proxyPlayableUrl: prepared.proxyPlayableUrl,
        audioPath: prepared.audioFilePath,
        audioPlayableUrl: prepared.audioPlayableUrl,
        hasAudio: prepared.hasAudio,
        durationMs: prepared.durationMs,
        width: prepared.width,
        height: prepared.height,
        proxySizeBytes: prepared.proxySizeBytes,
        label: cleanLabel,
        proxyStatus: 'ready',
      };

      setClipSources((prev) => [...prev, newClip]);
      setClipsOrder((prev) => [...prev, clipId]);
      setActiveClipId(clipId);
      setCurrentSec(0);
      setIsPlaying(false);

      if (!prepared.hasAudio && clipSources.length === 0) {
        setWorkMode('manual_cut_keep');
      }
      if (clipSources.length === 0) {
        // Auto-match initial ratio hint to source orientation without forcing phone rotation
        const isPortraitSource = prepared.height > prepared.width;
        setFinalExportConfig((prev) => ({
          ...prev,
          aspectRatio: isPortraitSource ? '9:16' : '16:9',
        }));
      }

      setTranscript([]);
      setAiRecommendations([]);
      setTitleOptions([]);

      const initialSeg: VideoSegment = {
        id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        clipSourceId: clipId,
        title: cleanLabel,
        startMs: 0,
        endMs: Math.max(1000, prepared.durationMs),
        decision: 'keep',
        speed: 1.0,
        zoomMode: 'none',
        transitionOut: 'cut',
        subtitleText: '',
        narrationDraft: '',
        titleSuggestions: [cleanLabel],
        textStylePreset: 'high_contrast_box',
      };
      setSegments((prev) => [...prev, initialSeg]);
      setSelectedSegmentId(initialSeg.id);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal menyiapkan proxy video.'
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
        const msg = err instanceof Error ? err.message : 'Gagal memilih video.';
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
    if (!vid || !activeClip) return;
    if (vid.paused) {
      vid.play().catch((e) => {
        setErrorMessage(`Gagal memutar proxy: ${e?.message || 'Error pemutaran'}`);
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

  // Multi-Video handlers
  const handleSelectClip = (clipId: string) => {
    setActiveClipId(clipId);
    setCurrentSec(0);
    setIsPlaying(false);
    const firstSeg = segments.find((s) => s.clipSourceId === clipId);
    if (firstSeg) setSelectedSegmentId(firstSeg.id);
  };

  const handleMoveClip = (clipId: string, dir: 'up' | 'down') => {
    setClipsOrder((prev) => {
      const idx = prev.indexOf(clipId);
      if (idx < 0) return prev;
      const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleRemoveClip = (clipId: string) => {
    const target = clipSources.find((c) => c.id === clipId);
    if (target) {
      const toClean = [target.proxyPath, target.audioPath].filter((p): p is string => Boolean(p));
      if (toClean.length > 0) cleanupProxies(toClean).catch(() => {});
    }
    setClipSources((prev) => prev.filter((c) => c.id !== clipId));
    setClipsOrder((prev) => prev.filter((id) => id !== clipId));
    setSegments((prev) => {
      const rem = prev.filter((s) => s.clipSourceId !== clipId);
      if (selectedSegmentId && !rem.some((s) => s.id === selectedSegmentId)) {
        setSelectedSegmentId(rem[0]?.id ?? null);
      }
      return rem;
    });
    if (activeClipId === clipId) {
      const nextClip = clipSources.find((c) => c.id !== clipId);
      setActiveClipId(nextClip?.id ?? null);
      setCurrentSec(0);
      setIsPlaying(false);
    }
  };

  const handleAddSegmentForClip = (clipId: string) => {
    const clip = clipSources.find((c) => c.id === clipId);
    if (!clip) return;
    setActiveClipId(clipId);
    const clipSegCount = segments.filter((s) => s.clipSourceId === clipId).length;
    const end = Math.min(clip.durationMs, 4000);
    const newSeg: VideoSegment = {
      id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
      clipSourceId: clipId,
      title: `${clip.label} #${clipSegCount + 1}`,
      startMs: 0,
      endMs: Math.max(500, end),
      decision: 'keep',
      speed: 1.0,
      zoomMode: 'none',
      transitionOut: 'cut',
      subtitleText: '',
      narrationDraft: '',
      titleSuggestions: [clip.label],
      textStylePreset: 'high_contrast_box',
    };
    setSegments((prev) => [...prev, newSeg]);
    setSelectedSegmentId(newSeg.id);
  };

  const handleAddSegmentAtPlayhead = () => {
    if (!activeClip) return;
    const cursorMs = Math.min(
      Math.round(currentSec * 1000),
      Math.max(0, activeClip.durationMs - 1000)
    );
    const end = Math.min(activeClip.durationMs, cursorMs + 3000);
    const newSeg: VideoSegment = {
      id: `seg-${Date.now()}`,
      clipSourceId: activeClip.id,
      title: `Segmen ${segments.length + 1}`,
      startMs: cursorMs,
      endMs: Math.max(cursorMs + 500, end),
      decision: 'keep',
      speed: 1.0,
      zoomMode: 'none',
      transitionOut: 'cut',
      subtitleText: '',
      narrationDraft: '',
      titleSuggestions: titleOptions.slice(0, 3),
      textStylePreset: 'high_contrast_box',
    };
    setSegments((prev) => [...prev, newSeg]);
    setSelectedSegmentId(newSeg.id);
  };

  const handleSelectSegment = (id: string) => {
    setSelectedSegmentId(id);
    const seg = segments.find((s) => s.id === id);
    if (seg) {
      if (seg.clipSourceId !== activeClipId) {
        setActiveClipId(seg.clipSourceId);
      }
      setTimeout(() => handleSeekProxy(seg.startMs), 40);
    }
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
      setErrorMessage('Durasi terlalu pendek untuk dipecah.');
      return;
    }
    const mid = Math.round((target.startMs + target.endMs) / 2);
    const first: VideoSegment = { ...target, endMs: mid };
    const second: VideoSegment = {
      ...target,
      id: `seg-${Date.now()}`,
      title: `${target.title} (2)`,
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
    const cur = segments[idx];
    const next = segments[idx + 1];
    if (cur.clipSourceId !== next.clipSourceId) {
      setErrorMessage('Pilih segmen dari sumber klip yang sama untuk digabung.');
      return;
    }
    const merged: VideoSegment = {
      ...cur,
      startMs: Math.min(cur.startMs, next.startMs),
      endMs: Math.max(cur.endMs, next.endMs),
      subtitleText: [cur.subtitleText, next.subtitleText].filter(Boolean).join(' '),
      narrationDraft: [cur.narrationDraft, next.narrationDraft].filter(Boolean).join(' '),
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

  // AI & TTS
  const handleRunAiAnalysis = async () => {
    if (!activeClip) return;
    setAiError(null);
    setAiWarning(null);
    setIsAnalyzingAi(true);
    try {
      const res = await analyzeAudioWithAi({
        audioPlayableUrl: activeClip.audioPlayableUrl,
        hasAudio: activeClip.hasAudio,
        durationMs: activeClip.durationMs,
        videoTitle: activeClip.label,
      });
      setTranscript(res.transcript);
      setAiRecommendations(res.recommendedClips);
      setTitleOptions(res.titleOptions);
      if (res.warning) setAiWarning(res.warning);
      if (selectedSegmentId) {
        handleUpdateSegment(selectedSegmentId, {
          textStylePreset: res.textStylePreset,
          titleSuggestions: res.titleOptions,
        });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Analisis AI gagal.');
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  const handleUseSafeTemplate = () => {
    if (!activeClip) return;
    const tpl = createSafeManualTemplate(activeClip.durationMs, activeClip.label);
    setTranscript(tpl.transcript);
    setAiRecommendations(tpl.recommendedClips);
    setTitleOptions(tpl.titleOptions);
    setAiWarning(tpl.warning || null);
    setAiError(null);
  };

  const handleApplyRecommendation = (rec: AiClipRecommendation) => {
    if (!activeClip) return;
    const newSeg: VideoSegment = {
      id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      clipSourceId: activeClip.id,
      title: rec.titleHook,
      startMs: rec.startMs,
      endMs: rec.endMs,
      decision: 'keep',
      speed: 1.0,
      zoomMode: 'none',
      transitionOut: 'cut',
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
    if (aiRecommendations.length === 0 || !activeClip) return;
    const mapped: VideoSegment[] = aiRecommendations.map((rec, idx) => ({
      id: `seg-ai-${Date.now()}-${idx}`,
      clipSourceId: activeClip.id,
      title: rec.titleHook,
      startMs: rec.startMs,
      endMs: rec.endMs,
      decision: 'keep',
      speed: 1.0,
      zoomMode: 'none',
      transitionOut: 'cut',
      subtitleText: rec.subtitleText,
      narrationDraft: rec.narrationDraft,
      titleSuggestions: rec.titleSuggestions,
      textStylePreset: 'high_contrast_box',
    }));
    setSegments((prev) => [
      ...prev.filter((s) => s.clipSourceId !== activeClip.id),
      ...mapped,
    ]);
    setSelectedSegmentId(mapped[0].id);
    handleSeekProxy(mapped[0].startMs);
  };

  const handleSpeakTts = async (text: string) => {
    setErrorMessage(null);
    try {
      await speakNarration(text, ttsRate, ttsPitch);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memutar TTS.');
    }
  };

  const handleStopTts = async () => {
    try {
      await stopNarration();
    } catch {
      // ignore
    }
  };

  const handleSynthesizeTts = async (segId: string, text: string) => {
    setErrorMessage(null);
    setIsSynthesizingTts(true);
    try {
      const res = await synthesizeNarrationToFile(text, ttsRate, ttsPitch);
      handleUpdateSegment(segId, {
        ttsAudioPath: res.audioFilePath || `browser-tts://${res.fileName}`,
        ttsPlayableUrl: res.playableUrl,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membuat file TTS.');
    } finally {
      setIsSynthesizingTts(false);
    }
  };

  // Ordered Keep segments
  const orderedKeepSegments = useMemo(() => {
    const orderIndex = new Map<string, number>();
    clipsOrder.forEach((id, i) => orderIndex.set(id, i));

    return segments
      .filter((s) => s.decision === 'keep' && s.endMs > s.startMs)
      .slice()
      .sort((a, b) => {
        const orderA = orderIndex.get(a.clipSourceId) ?? 999;
        const orderB = orderIndex.get(b.clipSourceId) ?? 999;
        if (orderA !== orderB) return orderA - orderB;
        return a.startMs - b.startMs;
      });
  }, [segments, clipsOrder]);

  const totalKeepDurationSec = useMemo(
    () =>
      orderedKeepSegments.reduce(
        (acc, s) => acc + (s.endMs - s.startMs) / 1000 / Math.max(0.25, s.speed || 1),
        0
      ),
    [orderedKeepSegments]
  );

  const handleExportMergedFinal = async () => {
    if (orderedKeepSegments.length === 0) return;
    setErrorMessage(null);
    setExportResult(null);
    setIsExporting(true);
    setExportProgress(5);
    setExportStepMessage('Merender dari video asli...');

    try {
      const payloadSegments = orderedKeepSegments
        .map((seg) => {
          const clip = clipSources.find((c) => c.id === seg.clipSourceId);
          if (!clip) return null;
          return {
            id: seg.id,
            title: seg.title,
            originalUri: clip.uriOrPath,
            startMs: seg.startMs,
            endMs: seg.endMs,
            speed: seg.speed,
            zoomMode: seg.zoomMode,
            transitionOut: seg.transitionOut,
            hasAudio: clip.hasAudio,
            ttsAudioPath: seg.ttsAudioPath ?? null,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      const res = await exportMergedKeepSegments(
        {
          segments: payloadSegments,
          aspectRatio: finalExportConfig.aspectRatio,
          resolution: finalExportConfig.resolution,
          mergeKeepSegments: finalExportConfig.mergeKeepSegments,
          fastCopy: finalExportConfig.fastCopy,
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
      setErrorMessage(err instanceof Error ? err.message : 'Ekspor gagal.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCleanupProxies = async () => {
    setErrorMessage(null);
    try {
      const pathsToClean: string[] = [];
      for (const clip of clipSources) {
        if (clip.proxyPath) pathsToClean.push(clip.proxyPath);
        if (clip.audioPath) pathsToClean.push(clip.audioPath);
      }
      for (const seg of segments) {
        if (seg.ttsAudioPath) pathsToClean.push(seg.ttsAudioPath);
      }

      const res = await cleanupProxies(pathsToClean);
      setCleanupResult(res);
      setClipSources([]);
      setClipsOrder([]);
      setActiveClipId(null);
      setSegments([]);
      setSelectedSegmentId(null);
      setTranscript([]);
      setAiRecommendations([]);
      setActiveTool(null);
      setIsPlaying(false);
      setCurrentSec(0);
      refreshStorage();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membersihkan cache.');
    }
  };

  // Live overlay & effects preview
  const activeOverlaySegment = useMemo(() => {
    if (!activeClip) return null;
    const currentMs = currentSec * 1000;
    return (
      segments.find(
        (s) =>
          s.clipSourceId === activeClip.id && currentMs >= s.startMs && currentMs <= s.endMs
      ) ||
      selectedSegment ||
      null
    );
  }, [segments, activeClip, currentSec, selectedSegment]);

  useEffect(() => {
    if (videoRef.current) {
      const spd = activeOverlaySegment?.speed ?? 1.0;
      videoRef.current.playbackRate = Math.min(4, Math.max(0.25, spd));
    }
  }, [activeOverlaySegment?.speed, activeClip?.id]);

  const liveEffectStyle = useMemo<React.CSSProperties>(() => {
    if (!activeOverlaySegment) return {};
    const curMs = currentSec * 1000;
    const segDur = Math.max(300, activeOverlaySegment.endMs - activeOverlaySegment.startMs);
    const localProgress = Math.min(
      1,
      Math.max(0, (curMs - activeOverlaySegment.startMs) / segDur)
    );

    let scale = 1;
    if (activeOverlaySegment.zoomMode === 'zoom_in') {
      scale = 1 + 0.22 * localProgress;
    } else if (activeOverlaySegment.zoomMode === 'zoom_out') {
      scale = 1.22 - 0.22 * localProgress;
    } else if (activeOverlaySegment.zoomMode === 'focus_center') {
      scale = 1.25;
    }

    const exitStart = 0.82;
    const exitProg =
      localProgress > exitStart
        ? Math.min(1, (localProgress - exitStart) / (1 - exitStart))
        : 0;

    let opacity = 1;
    let translateX = 0;
    if (activeOverlaySegment.transitionOut === 'fade' && exitProg > 0) {
      opacity = Math.max(0.1, 1 - exitProg * 0.9);
    } else if (activeOverlaySegment.transitionOut === 'slide' && exitProg > 0) {
      translateX = -exitProg * 45;
    }

    return {
      transform: `translateX(${translateX.toFixed(1)}%) scale(${scale.toFixed(3)})`,
      opacity,
      transition: 'transform 90ms linear, opacity 90ms linear',
    };
  }, [activeOverlaySegment, currentSec]);

  const renderPresetOverlayStyle = (preset: TextStylePresetId) => {
    switch (preset) {
      case 'high_contrast_box':
        return 'bg-zinc-950/90 text-amber-300 border border-amber-400/50 px-3 py-1 rounded-lg shadow-lg';
      case 'keyword_highlight':
        return 'bg-amber-400 text-zinc-950 px-2.5 py-0.5 rounded-md shadow-md';
      case 'clean_minimal':
      default:
        return 'text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] px-2.5 py-0.5';
    }
  };

  const durationSec = activeClip ? Math.max(0.5, activeClip.durationMs / 1000) : 0;

  const RatioIcon = (() => {
    switch (finalExportConfig.aspectRatio) {
      case '9:16':
        return RectangleVertical;
      case '1:1':
        return Square;
      case '4:5':
        return Frame;
      case '16:9':
      default:
        return RectangleHorizontal;
    }
  })();

  const previewContainerClass = (() => {
    switch (finalExportConfig.aspectRatio) {
      case '9:16':
        return 'aspect-[9/16] h-full max-h-full w-auto max-w-full';
      case '1:1':
        return 'aspect-square h-full max-h-full w-auto max-w-full';
      case '4:5':
        return 'aspect-[4/5] h-full max-h-full w-auto max-w-full';
      case '16:9':
      default:
        return 'aspect-video w-full max-w-full max-h-full';
    }
  })();

  const toggleTool = (toolId: StudioToolId) => {
    setActiveTool((prev) => (prev === toolId ? null : toolId));
  };

  const renderToolSheetBody = () => {
    if (!activeTool) return null;
    return (
      <StudioToolSheets
        activeTool={activeTool}
        storageInfo={storageInfo}
        isCheckingStorage={isCheckingStorage}
        onRefreshStorage={refreshStorage}
        onCleanupProxies={handleCleanupProxies}
        clipSources={clipSources}
        clipsOrder={clipsOrder}
        activeClipId={activeClipId}
        isPreparingProxy={isPreparingProxy}
        manualUri={manualUri}
        onChangeManualUri={setManualUri}
        onProcessManualUri={() => manualUri.trim() && runPrepareProxy(manualUri.trim())}
        onAddVideoClip={handlePickVideo}
        onSelectClip={handleSelectClip}
        onMoveClip={handleMoveClip}
        onRemoveClip={handleRemoveClip}
        onAddSegmentForClip={handleAddSegmentForClip}
        segments={segments}
        selectedSegment={selectedSegment}
        maxDurationMs={selectedClipSource?.durationMs || activeClip?.durationMs || 15000}
        onToggleDecision={handleToggleDecision}
        onUpdateSegment={handleUpdateSegment}
        onSplitSegment={handleSplitSegment}
        onMergeNextSegment={handleMergeNextSegment}
        onDeleteSegment={handleDeleteSegment}
        onSeekProxy={handleSeekProxy}
        workMode={workMode}
        onChangeWorkMode={setWorkMode}
        hasActiveAudio={activeClip?.hasAudio ?? true}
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
        ttsRate={ttsRate}
        ttsPitch={ttsPitch}
        onChangeTtsRate={setTtsRate}
        onChangeTtsPitch={setTtsPitch}
        isSynthesizingTts={isSynthesizingTts}
        onSpeakTts={handleSpeakTts}
        onStopTts={handleStopTts}
        onSynthesizeTts={handleSynthesizeTts}
        finalExportConfig={finalExportConfig}
        onChangeExportConfig={(patch) =>
          setFinalExportConfig((prev) => ({ ...prev, ...patch }))
        }
        keepCount={orderedKeepSegments.length}
        totalKeepDurationSec={totalKeepDurationSec}
        isExporting={isExporting}
        onExportFinal={handleExportMergedFinal}
      />
    );
  };

  return (
    <div className="safe-studio-shell h-[100dvh] w-full bg-zinc-950 text-zinc-100 flex flex-col overflow-hidden select-none">
      {/* Hidden File Input */}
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

      {/* Compact Top Bar with Short Badges */}
      <header className="h-13 px-2 bg-zinc-950 border-b border-zinc-800/80 flex items-center justify-between gap-1.5 shrink-0 z-20">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => toggleTool('storage')}
            aria-label="Status penyimpanan"
            title={
              storageInfo
                ? `${storageInfo.availableMb} MB tersisa`
                : 'Cek ruang penyimpanan'
            }
            className={`relative min-w-[46px] h-11 px-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
              activeTool === 'storage'
                ? 'bg-zinc-800 border-amber-500 text-amber-400'
                : 'bg-zinc-900 border-zinc-800 text-zinc-300'
            }`}
          >
            <div className="flex items-center gap-1">
              <HardDrive
                className={`w-3.5 h-3.5 ${
                  storageInfo
                    ? storageInfo.sufficientForEditing
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                    : 'text-zinc-400'
                }`}
              />
            </div>
            <span className="font-timecode text-[9px] leading-none tabular-nums">
              {storageInfo
                ? storageInfo.availableMb >= 1024
                  ? `${(storageInfo.availableMb / 1024).toFixed(1)}G`
                  : `${storageInfo.availableMb}M`
                : 'Ruang'}
            </span>
          </button>

          <button
            type="button"
            onClick={handlePickVideo}
            disabled={isPreparingProxy}
            aria-label="Tambah video asli"
            title="Pilih atau tambah video"
            className="min-w-[46px] h-11 px-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 text-amber-400 cursor-pointer whitespace-nowrap"
          >
            {isPreparingProxy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderPlus className="w-3.5 h-3.5" />
            )}
            <span className="text-[9px] font-medium leading-none text-zinc-200">+Video</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCycleAspectRatio}
            aria-label={`Ubah rasio layar (${finalExportConfig.aspectRatio})`}
            title={`Rasio: ${finalExportConfig.aspectRatio}`}
            className="min-w-[44px] h-11 px-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex flex-col items-center justify-center gap-0.5 text-zinc-200 cursor-pointer whitespace-nowrap"
          >
            <RatioIcon className="w-3.5 h-3.5" />
            <span className="font-timecode text-[9px] leading-none text-zinc-300">
              {finalExportConfig.aspectRatio}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCycleOrientationPref}
            aria-label={`Orientasi (${orientationPref})`}
            title={`Rotasi layar: ${orientationPref}`}
            className={`min-w-[44px] h-11 px-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
              orientationPref === 'sensor'
                ? 'bg-zinc-900 border-zinc-800 text-zinc-200'
                : 'bg-zinc-800 border-amber-500 text-amber-400'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span className="text-[9px] font-medium leading-none">
              {orientationPref === 'sensor'
                ? 'Auto'
                : orientationPref === 'portrait'
                ? 'Tegak'
                : 'Miring'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCleanupProxies}
            disabled={isPreparingProxy || isExporting}
            aria-label="Bersihkan cache"
            title="Bersihkan proxy & cache TTS"
            className="min-w-[44px] h-11 px-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 text-rose-400 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="text-[9px] font-medium leading-none text-zinc-300">Bersih</span>
          </button>

          <button
            type="button"
            onClick={handleExportMergedFinal}
            disabled={orderedKeepSegments.length === 0 || isExporting}
            aria-label="Ekspor video akhir"
            title="Ekspor gabungan video asli"
            className="relative min-w-[50px] h-11 px-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowUpFromLine className="w-3.5 h-3.5" />
            )}
            <span className="text-[9px] font-bold leading-none">
              {orderedKeepSegments.length > 0 ? `Ekspor(${orderedKeepSegments.length})` : 'Ekspor'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace (Portrait = Vertical Stack, Landscape = Left Canvas + Right Drawer + Right Rail) */}
      <div
        className={`flex-1 min-h-0 flex overflow-hidden ${
          isLandscape ? 'flex-row' : 'flex-col'
        }`}
      >
        {/* Canvas + Playback + Compact Segment Strip */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {/* Video Preview Stage */}
          <div className="flex-1 min-h-0 bg-black flex items-center justify-center p-2 relative overflow-hidden">
            {activeClip ? (
              <div
                className={`relative bg-black rounded-xl overflow-hidden flex items-center justify-center border border-zinc-800/80 ${previewContainerClass}`}
              >
                <video
                  key={activeClip.id}
                  ref={videoRef}
                  src={activeClip.proxyPlayableUrl}
                  playsInline
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onTimeUpdate={() => {
                    if (videoRef.current) setCurrentSec(videoRef.current.currentTime);
                  }}
                  style={liveEffectStyle}
                  className="w-full h-full object-cover"
                />

                {activeOverlaySegment && activeOverlaySegment.subtitleText.trim() && (
                  <div className="pointer-events-none absolute bottom-4 inset-x-3 flex justify-center">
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
              <button
                type="button"
                onClick={handlePickVideo}
                disabled={isPreparingProxy}
                aria-label="Pilih video untuk mulai mengedit"
                className="px-5 py-4 rounded-3xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 flex flex-col items-center justify-center gap-2 text-amber-400 cursor-pointer"
              >
                {isPreparingProxy ? (
                  <Loader2 className="w-8 h-8 animate-spin" />
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <Film className="w-6 h-6 text-zinc-400" />
                      <Plus className="w-5 h-5 text-amber-400" />
                    </div>
                    <span className="text-xs font-semibold text-zinc-200">Pilih Video</span>
                  </>
                )}
              </button>
            )}

            {/* Proxy / Export Progress Overlay */}
            {(isPreparingProxy || isExporting) && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[min(92%,320px)] p-2.5 rounded-xl bg-zinc-950/95 border border-zinc-700 shadow-2xl space-y-1.5 z-20">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-200 truncate flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                    <span className="truncate">
                      {isExporting ? exportStepMessage : proxyStepMessage}
                    </span>
                  </span>
                  <span className="font-timecode text-amber-400 tabular-nums ml-2">
                    {isExporting ? exportProgress : proxyProgress}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{ width: `${isExporting ? exportProgress : proxyProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Error / Cleanup / Export Result Floating Card */}
            {(errorMessage || cleanupResult || exportResult) && !isExporting && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[min(94%,360px)] p-3 rounded-2xl bg-zinc-950/95 border border-zinc-700 shadow-2xl space-y-2 z-30">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0 text-xs">
                    {errorMessage ? (
                      <>
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <span className="text-rose-200 break-words">{errorMessage}</span>
                      </>
                    ) : cleanupResult ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span className="font-timecode text-zinc-200">
                          -{cleanupResult.deletedCount} ({formatBytes(cleanupResult.freedBytes)})
                        </span>
                      </>
                    ) : exportResult ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span className="font-timecode text-zinc-100">
                          {formatBytes(exportResult.sizeBytes)} ·{' '}
                          {(exportResult.durationMs / 1000).toFixed(1)}s
                        </span>
                      </>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setCleanupResult(null);
                      setExportResult(null);
                    }}
                    aria-label="Tutup notifikasi"
                    className="w-7 h-7 rounded-lg bg-zinc-900 flex items-center justify-center text-zinc-400 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {exportResult?.playableUrl && (
                  <div className="space-y-2">
                    <video
                      src={exportResult.playableUrl}
                      controls
                      className="w-full rounded-lg bg-black max-h-36 border border-zinc-800"
                    />
                    {!isNativeAndroid() && (
                      <a
                        href={exportResult.playableUrl}
                        download={exportResult.fileName}
                        aria-label="Unduh hasil"
                        className="w-full min-h-[38px] rounded-xl bg-amber-500 text-zinc-950 flex items-center justify-center"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Thin Playback & Scrub Bar */}
          <div className="h-11 px-2.5 bg-zinc-950 border-t border-zinc-900 flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={!activeClip}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
              className="w-9 h-9 rounded-xl bg-amber-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 flex items-center justify-center shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <input
              type="range"
              min={0}
              max={durationSec || 1}
              step={0.05}
              disabled={!activeClip}
              value={Math.min(currentSec, durationSec || 1)}
              onChange={(e) => handleSeekProxy(Number(e.target.value) * 1000)}
              className="flex-1 accent-amber-500 cursor-pointer"
            />

            <span className="font-timecode text-[11px] text-zinc-300 tabular-nums shrink-0">
              {formatTimecode(currentSec)}
            </span>
          </div>

          {/* Compact Segment Chip Strip with Mini Badges */}
          <div className="h-12 px-2 bg-zinc-950 border-t border-zinc-900 flex items-center gap-1.5 overflow-x-auto shrink-0">
            <button
              type="button"
              disabled={!activeClip}
              onClick={handleAddSegmentAtPlayhead}
              aria-label="Tambah segmen"
              title="Tambah segmen di playhead"
              className="h-9 px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 disabled:opacity-30 flex items-center justify-center gap-1 text-amber-400 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="text-[10px] font-semibold">Seg</span>
            </button>

            {segments.map((seg, idx) => {
              const isSelected = seg.id === selectedSegmentId;
              const isKeep = seg.decision === 'keep';
              return (
                <div
                  key={seg.id}
                  onClick={() => handleSelectSegment(seg.id)}
                  className={`h-9 px-2 rounded-lg border flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-zinc-800 border-amber-500 text-white'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleDecision(seg.id);
                    }}
                    aria-label={isKeep ? 'Keep' : 'Discard'}
                    className={`h-5 px-1.5 rounded flex items-center gap-0.5 text-[9.5px] font-semibold ${
                      isKeep
                        ? 'bg-emerald-950 text-emerald-400'
                        : 'bg-zinc-950 text-zinc-500'
                    }`}
                  >
                    {isKeep ? <Check className="w-2.5 h-2.5" /> : <X className="w-2.5 h-2.5" />}
                    <span>{idx + 1}</span>
                  </button>

                  {Math.abs(seg.speed - 1) > 0.01 && (
                    <span className="font-timecode text-[9.5px] text-amber-400 bg-amber-500/10 px-1 rounded">
                      {seg.speed}x
                    </span>
                  )}
                  {seg.zoomMode !== 'none' && (
                    <span className="text-[9.5px] text-sky-400 bg-sky-500/10 px-1 rounded">
                      Zoom
                    </span>
                  )}
                  {seg.transitionOut !== 'cut' && (
                    <span className="text-[9.5px] text-violet-300 bg-violet-500/15 px-1 rounded">
                      {seg.transitionOut === 'fade' ? 'Fade' : 'Slide'}
                    </span>
                  )}
                  {seg.ttsAudioPath && (
                    <span className="text-[9.5px] text-emerald-400 bg-emerald-500/10 px-1 rounded">
                      TTS
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Tool Sheet (Bottom Sheet in Portrait / Side Drawer in Landscape) */}
        {activeTool && (
          <div
            className={
              isLandscape
                ? 'w-[300px] sm:w-[340px] bg-zinc-900 border-l border-zinc-800 flex flex-col min-h-0 shrink-0'
                : 'max-h-[40dvh] bg-zinc-900 border-t border-zinc-800 flex flex-col shrink-0'
            }
          >
            <div className="h-9 px-3 border-b border-zinc-800/80 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-amber-400 min-w-0">
                {(() => {
                  const found = DOCK_TOOLS.find((t) => t.id === activeTool);
                  const Icon = found ? found.icon : HardDrive;
                  const title = found ? found.label : 'Penyimpanan';
                  return (
                    <>
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="text-xs font-semibold text-zinc-100 truncate">
                        {title}
                      </span>
                    </>
                  );
                })()}
              </div>
              <button
                type="button"
                onClick={() => setActiveTool(null)}
                aria-label="Tutup panel"
                className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-3 overflow-y-auto">{renderToolSheetBody()}</div>
          </div>
        )}

        {/* Feature Dock with Short Labels & Mini Badges */}
        <nav
          aria-label="Dock Fitur VideoQu"
          className={
            isLandscape
              ? 'w-16 bg-zinc-950 border-l border-zinc-800 flex flex-col items-center py-2 px-1 gap-1.5 overflow-y-auto shrink-0'
              : 'h-14 px-1.5 bg-zinc-950 border-t border-zinc-800 flex items-center justify-between sm:justify-center gap-1 overflow-x-auto shrink-0'
          }
        >
          {DOCK_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            let badgeText: string | null = null;
            if (tool.id === 'clips' && clipSources.length > 0) {
              badgeText = String(clipSources.length);
            } else if (tool.id === 'trim' && orderedKeepSegments.length > 0) {
              badgeText = String(orderedKeepSegments.length);
            } else if (tool.id === 'speed' && selectedSegment && Math.abs(selectedSegment.speed - 1) > 0.01) {
              badgeText = `${selectedSegment.speed}x`;
            } else if (tool.id === 'zoom' && selectedSegment && selectedSegment.zoomMode !== 'none') {
              badgeText = 'On';
            } else if (tool.id === 'transition' && selectedSegment && selectedSegment.transitionOut !== 'cut') {
              badgeText = selectedSegment.transitionOut === 'fade' ? 'Fd' : 'Sl';
            } else if (tool.id === 'tts' && selectedSegment?.ttsAudioPath) {
              badgeText = '✓';
            }

            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => toggleTool(tool.id)}
                aria-label={tool.label}
                title={tool.label}
                className={`relative min-w-[50px] h-11 px-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
                  isLandscape ? 'w-full' : ''
                } ${
                  active
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-900/70 hover:bg-zinc-800 text-zinc-300'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[9.5px] font-medium leading-none tracking-tight">
                  {tool.shortLabel}
                </span>
                {badgeText && (
                  <span
                    className={`absolute top-0.5 right-0.5 min-w-[15px] h-3.5 px-1 rounded font-timecode text-[8.5px] font-bold flex items-center justify-center leading-none border ${
                      active
                        ? 'bg-zinc-950 text-amber-400 border-zinc-800'
                        : 'bg-amber-500 text-zinc-950 border-zinc-950'
                    }`}
                  >
                    {badgeText}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
