import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Layers,
  Loader2,
  Pause,
  Play,
  Trash2,
  Volume2,
  VolumeX,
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
  speakNarration,
  stopNarration,
  synthesizeNarrationToFile,
} from '../../services/videoEngine';
import {
  AiClipRecommendation,
  AspectRatioId,
  CleanupProxiesResult,
  ClipSource,
  EngineStatus,
  FinalExportConfig,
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

  // Storage & Multi-Video Clip Sources
  const [storageInfo, setStorageInfo] = useState<StorageCheckResult | null>(null);
  const [isCheckingStorage, setIsCheckingStorage] = useState(false);

  const [manualUri, setManualUri] = useState('');
  const [isPreparingProxy, setIsPreparingProxy] = useState(false);
  const [proxyProgress, setProxyProgress] = useState(0);
  const [proxyStepMessage, setProxyStepMessage] = useState('');

  const [clipSources, setClipSources] = useState<ClipSource[]>([]);
  const [clipsOrder, setClipsOrder] = useState<string[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  // Preview Playback States
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);

  // WorkMode, Final Export Config, Segments, AI & TTS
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

  // Export & Cleanup States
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

  // Derive ProxyPrepareResult shape from activeClip for AI / Timeline compatibility
  const activeProxyData: ProxyPrepareResult | null = useMemo(() => {
    if (!activeClip) return null;
    return {
      originalUri: activeClip.uriOrPath,
      displayName: activeClip.label,
      proxyFilePath: activeClip.proxyPath,
      proxyPlayableUrl: activeClip.proxyPlayableUrl,
      audioFilePath: activeClip.audioPath,
      audioPlayableUrl: activeClip.audioPlayableUrl,
      hasAudio: activeClip.hasAudio,
      durationMs: activeClip.durationMs,
      width: activeClip.width,
      height: activeClip.height,
      proxyWidth: Math.min(480, activeClip.width),
      proxyHeight: Math.min(480, activeClip.height),
      proxySizeBytes: activeClip.proxySizeBytes,
    };
  }, [activeClip]);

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

      // Reset AI results when replacing or adding new primary clip context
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
        subtitleText: clipSources.length === 0 ? 'Teks Sorotan VideoQu' : cleanLabel,
        narrationDraft: prepared.hasAudio
          ? ''
          : 'Tulis narasi suara untuk video tanpa suara ini.',
        titleSuggestions: [cleanLabel],
        textStylePreset: 'high_contrast_box',
      };
      setSegments((prev) => [...prev, initialSeg]);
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
    if (!vid || !activeClip) return;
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

  // Multi-Video Actions
  const handleSelectClip = (clipId: string) => {
    setActiveClipId(clipId);
    setCurrentSec(0);
    setIsPlaying(false);
    const firstSeg = segments.find((s) => s.clipSourceId === clipId);
    if (firstSeg) {
      setSelectedSegmentId(firstSeg.id);
    }
  };

  const handleMoveClip = (clipId: string, direction: 'up' | 'down') => {
    setClipsOrder((prev) => {
      const idx = prev.indexOf(clipId);
      if (idx < 0) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleRemoveClip = async (clipId: string) => {
    const target = clipSources.find((c) => c.id === clipId);
    if (target) {
      const toClean = [target.proxyPath, target.audioPath].filter((p): p is string => Boolean(p));
      if (toClean.length > 0) {
        cleanupProxies(toClean).catch(() => {});
      }
    }
    setClipSources((prev) => prev.filter((c) => c.id !== clipId));
    setClipsOrder((prev) => prev.filter((id) => id !== clipId));
    setSegments((prev) => {
      const remaining = prev.filter((s) => s.clipSourceId !== clipId);
      if (selectedSegmentId && !remaining.some((s) => s.id === selectedSegmentId)) {
        setSelectedSegmentId(remaining[0]?.id ?? null);
      }
      return remaining;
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

  // Segment Actions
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

  const handleAddSegment = () => {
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
    if (current.clipSourceId !== next.clipSourceId) {
      setErrorMessage('Hanya segmen dari sumber video yang sama yang dapat digabung langsung.');
      return;
    }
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
    if (!activeProxyData) return;
    setAiError(null);
    setAiWarning(null);
    setIsAnalyzingAi(true);
    try {
      const result = await analyzeAudioWithAi({
        audioPlayableUrl: activeProxyData.audioPlayableUrl,
        hasAudio: activeProxyData.hasAudio,
        durationMs: activeProxyData.durationMs,
        videoTitle: activeProxyData.displayName,
      });
      setTranscript(result.transcript);
      setAiRecommendations(result.recommendedClips);
      setTitleOptions(result.titleOptions);
      if (result.warning) setAiWarning(result.warning);

      if (selectedSegmentId) {
        handleUpdateSegment(selectedSegmentId, {
          textStylePreset: result.textStylePreset,
          titleSuggestions: result.titleOptions,
        });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal menjalankan analisis AI.');
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  const handleUseSafeTemplate = () => {
    if (!activeProxyData) return;
    const tpl = createSafeManualTemplate(activeProxyData.durationMs, activeProxyData.displayName);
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

  // Ordered Keep Segments across Multi-Video Clip Order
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
    setExportStepMessage(
      `Menyiapkan ekspor ${orderedKeepSegments.length} segmen Keep dari video asli...`
    );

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
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Gagal mengekspor gabungan segmen Keep dari video asli.'
      );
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
      setIsPlaying(false);
      setCurrentSec(0);
      refreshStorage();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal membersihkan file sementara.'
      );
    }
  };

  // Active segment matching current playhead (or selected segment) for live effects & subtitle preview
  const activeOverlaySegment = useMemo(() => {
    if (!activeClip) return null;
    const currentMs = currentSec * 1000;
    return (
      segments.find(
        (s) =>
          s.clipSourceId === activeClip.id && currentMs >= s.startMs && currentMs <= s.endMs
      ) ||
      segments.find((s) => s.id === selectedSegmentId) ||
      null
    );
  }, [segments, activeClip, currentSec, selectedSegmentId]);

  // Sync proxy <video> playbackRate to selected/active segment speed
  useEffect(() => {
    if (videoRef.current) {
      const spd = activeOverlaySegment?.speed ?? 1.0;
      videoRef.current.playbackRate = Math.min(4, Math.max(0.25, spd));
    }
  }, [activeOverlaySegment?.speed, activeClip?.id]);

  // Compute live CSS transform + opacity preview for zoomMode and transitionOut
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
        return 'bg-zinc-950/90 text-amber-300 border border-amber-400/50 px-3.5 py-1.5 rounded-lg shadow-lg';
      case 'keyword_highlight':
        return 'bg-amber-400 text-zinc-950 px-3 py-1 rounded-md shadow-md tracking-tight';
      case 'clean_minimal':
      default:
        return 'text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] px-3 py-1';
    }
  };

  const durationSec = activeClip ? Math.max(0.5, activeClip.durationMs / 1000) : 0;

  const previewFrameClass = (() => {
    switch (finalExportConfig.aspectRatio) {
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
        {/* Left Column: Storage, Video Picker, Proxy Player + Effects Preview, and Final Merged Export */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Studio Multi-Video & Proxy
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
                <span>
                  {isPreparingProxy
                    ? 'Memproses...'
                    : clipSources.length > 0
                    ? 'Tambah Video Asli'
                    : 'Pilih Video Asli'}
                </span>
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

            {activeClip && (
              <div className="pt-2.5 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {activeClip.hasAudio ? (
                    <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-zinc-500 shrink-0" />
                  )}
                  <span className="font-semibold text-zinc-100 truncate max-w-[180px]">
                    {activeClip.label}
                  </span>
                  <span className="text-zinc-400 font-timecode tabular-nums">
                    {activeClip.width}x{activeClip.height} ·{' '}
                    {activeClip.hasAudio ? 'Audio Ada' : 'Silent'}
                  </span>
                </div>

                {onAddProxyToTimeline && activeProxyData && (
                  <button
                    type="button"
                    onClick={() => onAddProxyToTimeline(activeProxyData)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer"
                  >
                    Buka di Timeline
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Proxy Video Player + Live Effects & Text Style Preset Overlay */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-center bg-black rounded-xl border border-zinc-800 min-h-[240px] p-3 overflow-hidden">
              {activeClip ? (
                <div
                  className={`relative bg-black rounded-lg overflow-hidden flex items-center justify-center ${previewFrameClass}`}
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

                  {activeOverlaySegment && (
                    <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 text-[10px] font-timecode bg-zinc-950/80 border border-zinc-800 text-zinc-200 px-2 py-0.5 rounded-md">
                      <span className="text-amber-400">{activeOverlaySegment.speed}x</span>
                      {activeOverlaySegment.zoomMode !== 'none' && (
                        <span>· {activeOverlaySegment.zoomMode}</span>
                      )}
                      {activeOverlaySegment.transitionOut !== 'cut' && (
                        <span>· {activeOverlaySegment.transitionOut}</span>
                      )}
                    </div>
                  )}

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
                    Tambahkan satu atau beberapa video asli untuk menyusun segmen Keep, efek Speed /
                    Zoom / Transisi, AI Shorts, dan narasi TTS.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  disabled={!activeClip}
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
                    onClick={() =>
                      setFinalExportConfig((prev) => ({ ...prev, aspectRatio: ratio }))
                    }
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-timecode font-semibold cursor-pointer ${
                      finalExportConfig.aspectRatio === ratio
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

          {/* Final Merged Export Settings & Actions */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-white">
                Pengaturan Ekspor Gabungan (Video Asli)
              </span>
              <span className="font-timecode text-amber-400 tabular-nums">
                {orderedKeepSegments.length} segmen Keep · {totalKeepDurationSec.toFixed(1)}d
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                <span className="block text-[11px] text-zinc-400">Resolusi Output</span>
                <div className="grid grid-cols-2 gap-1">
                  {(['720p', '1080p'] as const).map((resOpt) => (
                    <button
                      key={resOpt}
                      type="button"
                      onClick={() =>
                        setFinalExportConfig((prev) => ({ ...prev, resolution: resOpt }))
                      }
                      className={`min-h-[34px] rounded-lg text-xs font-timecode font-semibold cursor-pointer ${
                        finalExportConfig.resolution === resOpt
                          ? 'bg-zinc-800 text-amber-400 border border-amber-500/60'
                          : 'bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {resOpt}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setFinalExportConfig((prev) => ({
                    ...prev,
                    mergeKeepSegments: !prev.mergeKeepSegments,
                  }))
                }
                className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                  finalExportConfig.mergeKeepSegments
                    ? 'bg-zinc-800/80 border-amber-500 text-white'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <div className="text-xs font-semibold">
                  {finalExportConfig.mergeKeepSegments
                    ? 'Gabung Semua Keep (1 File)'
                    : 'Ekspor Segmen Pertama Saja'}
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {clipSources.length} video sumber · Efek diterapkan
                </div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={orderedKeepSegments.length === 0 || isExporting}
                onClick={handleExportMergedFinal}
                className="min-h-[46px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Layers className="w-4 h-4" />
                )}
                <span>
                  {isExporting
                    ? 'Merender Hasil Akhir...'
                    : 'Export Gabungan / Hasil Akhir'}
                </span>
              </button>

              <button
                type="button"
                disabled={isPreparingProxy || isExporting}
                onClick={handleCleanupProxies}
                className="min-h-[46px] px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>Bersihkan Proxy & Cache</span>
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
                    <div className="font-semibold text-white">Ekspor Gabungan Video Asli Selesai</div>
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
                    <span>Unduh Hasil Akhir</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Multi-Video, Mode Kerja, Keep/Discard + Effects, AI & TTS */}
        <div className="lg:col-span-6">
          <SegmentAiPanel
            proxyData={activeProxyData}
            clipSources={clipSources}
            clipsOrder={clipsOrder}
            activeClipId={activeClipId}
            isPreparingProxy={isPreparingProxy}
            onAddVideoClip={handlePickVideo}
            onSelectClip={handleSelectClip}
            onMoveClip={handleMoveClip}
            onRemoveClip={handleRemoveClip}
            onAddSegmentForClip={handleAddSegmentForClip}
            workMode={workMode}
            onChangeWorkMode={setWorkMode}
            segments={segments}
            selectedSegmentId={selectedSegmentId}
            onSelectSegment={handleSelectSegment}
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
