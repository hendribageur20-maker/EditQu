import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import {
  AspectRatioId,
  CleanupProxiesResult,
  EngineStatus,
  ExportResultInfo,
  ExportSettings,
  MediaAsset,
  OriginalSegmentExportResult,
  ProxyPrepareResult,
  StorageCheckResult,
  TextOverlay,
  TimelineClip,
  TransitionMode,
  TtsSynthResult,
  VideoSegment,
  ZoomMode,
} from '../types';

export interface VideoEditorPluginContract {
  getEngineInfo(): Promise<{
    engine: string;
    version: string;
    hardwareAccelerated: boolean;
    platform: string;
  }>;
  setOrientationMode(options: { mode: 'sensor' | 'portrait' | 'landscape' }): Promise<{
    mode: string;
  }>;
  checkAvailableStorage(): Promise<StorageCheckResult>;
  pickVideo(): Promise<{
    uri: string;
    displayName: string;
  }>;
  probeVideo(options: { uri: string }): Promise<{
    durationMs: number;
    width: number;
    height: number;
    rotation: number;
    hasAudio?: boolean;
  }>;
  prepareProxyAndAudio(options: { uriOrPath: string }): Promise<{
    originalUri: string;
    proxyFilePath: string;
    audioFilePath: string | null;
    hasAudio: boolean;
    durationMs: number;
    width: number;
    height: number;
    proxyWidth: number;
    proxyHeight: number;
    proxySizeBytes: number;
  }>;
  exportSegmentFromOriginal(options: {
    originalUri: string;
    startMs: number;
    endMs: number;
    aspectRatio: AspectRatioId;
    fastCopy: boolean;
  }): Promise<{
    outputUri: string;
    outputPath: string;
    fileName: string;
    sizeBytes: number;
    durationMs: number;
    modeUsed: string;
  }>;
  exportKeepSegmentsFromOriginal(options: {
    originalUri: string;
    segments: Array<{
      id: string;
      title: string;
      startMs: number;
      endMs: number;
    }>;
    aspectRatio: AspectRatioId;
    fastCopy: boolean;
  }): Promise<{
    outputUri: string;
    outputPath: string;
    fileName: string;
    sizeBytes: number;
    durationMs: number;
    modeUsed: string;
  }>;
  exportMergedKeepSegments(options: {
    segments: Array<{
      id: string;
      title: string;
      originalUri: string;
      startMs: number;
      endMs: number;
      speed: number;
      zoomMode: ZoomMode;
      transitionOut: TransitionMode;
      hasAudio: boolean;
      ttsAudioPath?: string | null;
    }>;
    aspectRatio: AspectRatioId;
    resolution: '720p' | '1080p';
    mergeKeepSegments: boolean;
    fastCopy: boolean;
  }): Promise<{
    outputUri: string;
    outputPath: string;
    fileName: string;
    sizeBytes: number;
    durationMs: number;
    modeUsed: string;
  }>;
  cleanupProxies(options: { proxyPaths: string[] }): Promise<CleanupProxiesResult>;
  speakNarration(options: {
    text: string;
    rate?: number;
    pitch?: number;
  }): Promise<{ started: boolean; utteranceId: string }>;
  stopNarration(): Promise<void>;
  synthesizeNarrationToFile(options: {
    text: string;
    rate?: number;
    pitch?: number;
  }): Promise<{
    audioFilePath: string;
    fileName: string;
    sizeBytes: number;
  }>;
  exportVideo(options: {
    clips: Array<{
      uri: string;
      trimStartMs: number;
      trimEndMs: number;
      filter: string;
      brightness: number;
      contrast: number;
      muted: boolean;
    }>;
    resolution: string;
    aspectRatio: string;
    outputFileName: string;
  }): Promise<{
    outputPath: string;
    fileName: string;
    sizeBytes: number;
    durationMs: number;
  }>;
  cancelExport(): Promise<void>;
  addListener(
    eventName: 'exportProgress' | 'proxyProgress' | 'ttsState',
    listenerFunc: (data: { progress?: number; message?: string; status?: string }) => void
  ): Promise<PluginListenerHandle>;
}

export const VideoEditorNative = registerPlugin<VideoEditorPluginContract>('VideoEditor');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function getClipEffectiveDuration(clip: TimelineClip): number {
  const raw = Math.max(0.2, clip.trimEndSec - clip.trimStartSec);
  return raw / Math.max(0.25, clip.speed);
}

export function getTotalTimelineDuration(clips: TimelineClip[]): number {
  return clips.reduce((acc, clip) => acc + getClipEffectiveDuration(clip), 0);
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped - Math.floor(clamped)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function buildCssFilter(clip: TimelineClip): string {
  const parts: string[] = [];
  switch (clip.filter) {
    case 'vivid':
      parts.push('saturate(1.45)', 'contrast(1.12)');
      break;
    case 'warm':
      parts.push('sepia(0.28)', 'saturate(1.25)', 'brightness(1.04)');
      break;
    case 'noir':
      parts.push('grayscale(1)', 'contrast(1.25)');
      break;
    case 'cinema':
      parts.push('contrast(1.2)', 'saturate(0.88)', 'brightness(0.94)');
      break;
    case 'fade':
      parts.push('contrast(0.85)', 'brightness(1.08)', 'saturate(0.82)');
      break;
    default:
      break;
  }
  if (clip.brightness !== 0) {
    parts.push(`brightness(${(1 + clip.brightness).toFixed(2)})`);
  }
  if (clip.contrast !== 0) {
    parts.push(`contrast(${(1 + clip.contrast).toFixed(2)})`);
  }
  if (clip.saturation !== 0) {
    parts.push(`saturate(${(1 + clip.saturation).toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function resolveDimensions(
  resolution: '720p' | '1080p',
  aspectRatio: AspectRatioId
): { width: number; height: number } {
  const shortSide = resolution === '1080p' ? 1080 : 720;
  const longSide = resolution === '1080p' ? 1920 : 1280;
  switch (aspectRatio) {
    case '9:16':
      return { width: shortSide, height: longSide };
    case '1:1':
      return { width: shortSide, height: shortSide };
    case '4:5':
      return { width: shortSide, height: Math.round((shortSide * 5) / 4) };
    case '16:9':
    default:
      return { width: longSide, height: shortSide };
  }
}

export async function detectEngineStatus(): Promise<EngineStatus> {
  if (isNativeAndroid()) {
    try {
      const info = await VideoEditorNative.getEngineInfo();
      return {
        isNativeAndroid: true,
        engineLabel: info.engine,
        hardwareAccelerated: info.hardwareAccelerated,
      };
    } catch {
      return {
        isNativeAndroid: true,
        engineLabel: 'Kotlin + Media3 Transformer',
        hardwareAccelerated: true,
      };
    }
  }
  return {
    isNativeAndroid: false,
    engineLabel: 'Browser Preview (Bridge Kotlin Siap di APK)',
    hardwareAccelerated: false,
  };
}

export async function setOrientationMode(
  mode: 'sensor' | 'portrait' | 'landscape'
): Promise<void> {
  if (isNativeAndroid()) {
    await VideoEditorNative.setOrientationMode({ mode });
  }
}

export async function checkAvailableStorage(): Promise<StorageCheckResult> {
  if (isNativeAndroid()) {
    return VideoEditorNative.checkAvailableStorage();
  }

  if (navigator.storage && typeof navigator.storage.estimate === 'function') {
    const estimate = await navigator.storage.estimate();
    const quota = estimate.quota || 2 * 1024 * 1024 * 1024;
    const usage = estimate.usage || 0;
    const availableBytes = Math.max(0, quota - usage);
    const availableMb = Math.round((availableBytes / (1024 * 1024)) * 10) / 10;
    return {
      availableBytes,
      availableMb,
      totalBytes: quota,
      sufficientForEditing: availableBytes >= 150 * 1024 * 1024,
      cachePath: 'browser-cache://videoqu_proxies',
      exportPath: 'browser-downloads://VideoQu_Exports',
    };
  }

  return {
    availableBytes: 1024 * 1024 * 1024,
    availableMb: 1024,
    totalBytes: 2 * 1024 * 1024 * 1024,
    sufficientForEditing: true,
    cachePath: 'browser-cache://videoqu_proxies',
    exportPath: 'browser-downloads://VideoQu_Exports',
  };
}

export async function pickVideoNative(): Promise<{ uri: string; displayName: string }> {
  if (!isNativeAndroid()) {
    throw new Error('pickVideoNative hanya tersedia di perangkat Android APK.');
  }
  return VideoEditorNative.pickVideo();
}

export async function prepareProxyAndAudio(
  uriOrPath: string,
  options?: {
    displayName?: string;
    browserFile?: File;
    onProgress?: (progress: number, message?: string) => void;
  }
): Promise<ProxyPrepareResult> {
  if (isNativeAndroid()) {
    let listener: PluginListenerHandle | undefined;
    try {
      if (options?.onProgress) {
        listener = await VideoEditorNative.addListener('proxyProgress', (ev) => {
          options.onProgress?.(ev.progress ?? 0, ev.message);
        });
      }
      const res = await VideoEditorNative.prepareProxyAndAudio({ uriOrPath });
      return {
        originalUri: res.originalUri,
        displayName: options?.displayName || uriOrPath.split('/').pop() || 'Video Asli',
        proxyFilePath: res.proxyFilePath,
        proxyPlayableUrl: Capacitor.convertFileSrc(res.proxyFilePath),
        audioFilePath: res.audioFilePath,
        audioPlayableUrl: res.audioFilePath ? Capacitor.convertFileSrc(res.audioFilePath) : null,
        hasAudio: res.hasAudio,
        durationMs: res.durationMs,
        width: res.width,
        height: res.height,
        proxyWidth: res.proxyWidth,
        proxyHeight: res.proxyHeight,
        proxySizeBytes: res.proxySizeBytes,
      };
    } finally {
      if (listener) {
        await listener.remove();
      }
    }
  }

  const file = options?.browserFile;
  if (!file) {
    throw new Error('Di mode browser preview, pilih file video melalui tombol Pilih Video.');
  }

  options?.onProgress?.(20, 'Membaca metadata video asli...');
  const objectUrl = URL.createObjectURL(file);

  const meta = await new Promise<{
    durationMs: number;
    width: number;
    height: number;
    hasAudio: boolean;
  }>((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.src = objectUrl;
    video.onloadedmetadata = () => {
      const durationMs = Math.round((Number.isFinite(video.duration) ? video.duration : 5) * 1000);
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;

      const vidAny = video as HTMLVideoElement & {
        mozHasAudio?: boolean;
        webkitAudioDecodedByteCount?: number;
        audioTracks?: { length: number };
      };
      const hasAudio =
        Boolean(vidAny.mozHasAudio) ||
        Boolean(vidAny.audioTracks && vidAny.audioTracks.length > 0) ||
        (typeof vidAny.webkitAudioDecodedByteCount === 'number'
          ? vidAny.webkitAudioDecodedByteCount > 0
          : true);

      resolve({ durationMs, width, height, hasAudio });
    };
    video.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('File video tidak dapat didekode oleh browser.'));
    };
  });

  options?.onProgress?.(100, 'Preview siap (mode browser)');
  const proxyH =
    meta.width >= meta.height
      ? Math.min(480, meta.height)
      : Math.round((Math.min(480, meta.width) * meta.height) / meta.width);
  const proxyW =
    meta.width >= meta.height
      ? Math.round((proxyH * meta.width) / meta.height)
      : Math.min(480, meta.width);

  return {
    originalUri: objectUrl,
    displayName: file.name,
    proxyFilePath: objectUrl,
    proxyPlayableUrl: objectUrl,
    audioFilePath: meta.hasAudio ? objectUrl : null,
    audioPlayableUrl: meta.hasAudio ? objectUrl : null,
    hasAudio: meta.hasAudio,
    durationMs: meta.durationMs,
    width: meta.width,
    height: meta.height,
    proxyWidth: proxyW,
    proxyHeight: proxyH,
    proxySizeBytes: file.size,
  };
}

export async function exportSegmentFromOriginal(
  params: {
    originalUri: string;
    startMs: number;
    endMs: number;
    aspectRatio: AspectRatioId;
    fastCopy: boolean;
  },
  options?: {
    onProgress?: (progress: number, message?: string) => void;
    abortSignal?: AbortSignal;
  }
): Promise<OriginalSegmentExportResult> {
  return exportKeepSegmentsFromOriginal(
    {
      originalUri: params.originalUri,
      segments: [
        {
          id: 'single-cut',
          title: 'Potongan',
          startMs: params.startMs,
          endMs: params.endMs,
        },
      ],
      aspectRatio: params.aspectRatio,
      fastCopy: params.fastCopy,
    },
    options
  );
}

export async function exportKeepSegmentsFromOriginal(
  params: {
    originalUri: string;
    segments: Array<Pick<VideoSegment, 'id' | 'title' | 'startMs' | 'endMs'>>;
    aspectRatio: AspectRatioId;
    fastCopy: boolean;
  },
  options?: {
    onProgress?: (progress: number, message?: string) => void;
    abortSignal?: AbortSignal;
  }
): Promise<OriginalSegmentExportResult> {
  const validSegments = params.segments.filter((s) => s.endMs > s.startMs);
  if (validSegments.length === 0) {
    throw new Error('Tidak ada segmen Keep dengan rentang waktu yang valid untuk diekspor.');
  }

  if (isNativeAndroid()) {
    let listener: PluginListenerHandle | undefined;
    try {
      if (options?.onProgress) {
        listener = await VideoEditorNative.addListener('exportProgress', (ev) => {
          options.onProgress?.(ev.progress ?? 0, ev.message);
        });
      }
      if (validSegments.length === 1) {
        const seg = validSegments[0];
        const res = await VideoEditorNative.exportSegmentFromOriginal({
          originalUri: params.originalUri,
          startMs: seg.startMs,
          endMs: seg.endMs,
          aspectRatio: params.aspectRatio,
          fastCopy: params.fastCopy,
        });
        return {
          ...res,
          playableUrl: Capacitor.convertFileSrc(res.outputPath),
        };
      }
      const res = await VideoEditorNative.exportKeepSegmentsFromOriginal({
        originalUri: params.originalUri,
        segments: validSegments.map((s) => ({
          id: s.id,
          title: s.title,
          startMs: s.startMs,
          endMs: s.endMs,
        })),
        aspectRatio: params.aspectRatio,
        fastCopy: params.fastCopy,
      });
      return {
        ...res,
        playableUrl: Capacitor.convertFileSrc(res.outputPath),
      };
    } finally {
      if (listener) {
        await listener.remove();
      }
    }
  }

  // Fallback Browser Preview: render semua segmen Keep secara berurutan dari sumber video asli
  const video = document.createElement('video');
  video.src = params.originalUri;
  video.muted = true;
  video.playsInline = true;

  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error('Gagal memuat video asli untuk ekspor di browser.'));
  });

  const srcW = video.videoWidth || 1280;
  const srcH = video.videoHeight || 720;
  const targetDims =
    params.fastCopy && validSegments.length === 1
      ? { width: srcW, height: srcH }
      : resolveDimensions('720p', params.aspectRatio);

  const canvas = document.createElement('canvas');
  canvas.width = targetDims.width;
  canvas.height = targetDims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context tidak tersedia.');
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 3_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('MediaRecorder gagal merekam segmen video.'));
  });

  recorder.start(200);
  const stepSec = 1 / 24;
  const totalDurationMs = validSegments.reduce((acc, s) => acc + (s.endMs - s.startMs), 0);
  const totalFramesAll = Math.max(
    1,
    validSegments.reduce((acc, s) => acc + Math.max(1, Math.round((s.endMs - s.startMs) / 1000 / stepSec)), 0)
  );
  let renderedFrames = 0;

  try {
    for (const seg of validSegments) {
      const startSec = seg.startMs / 1000;
      const endSec = seg.endMs / 1000;
      const segFrames = Math.max(1, Math.round((endSec - startSec) / stepSec));

      for (let f = 0; f < segFrames; f++) {
        if (options?.abortSignal?.aborted) {
          recorder.stop();
          throw new Error('Ekspor dibatalkan.');
        }

        const targetTime = Math.min(endSec, startSec + f * stepSec);
        video.currentTime = targetTime;
        await new Promise<void>((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          setTimeout(() => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          }, 90);
        });

        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawCoverImage(ctx, video, srcW, srcH, canvas.width, canvas.height, 1);

        renderedFrames++;
        const pct = Math.min(98, Math.round((renderedFrames / totalFramesAll) * 100));
        options?.onProgress?.(pct, `Merender segmen ${seg.title} dari video asli...`);
        await new Promise((r) => setTimeout(r, 40));
      }
    }

    recorder.stop();
    const blob = await done;
    options?.onProgress?.(100, 'Ekspor selesai');

    const fileName = `VideoQu_Keep_${Date.now()}.webm`;
    const blobUrl = URL.createObjectURL(blob);

    return {
      outputUri: blobUrl,
      outputPath: fileName,
      playableUrl: blobUrl,
      fileName,
      sizeBytes: blob.size,
      durationMs: totalDurationMs,
      modeUsed:
        params.fastCopy && validSegments.length === 1
          ? 'browser-canvas-copy'
          : `browser-batch-${params.aspectRatio}`,
    };
  } catch (err) {
    if (recorder.state !== 'inactive') recorder.stop();
    throw err;
  }
}

export interface MergedKeepSegmentInput {
  id: string;
  title: string;
  originalUri: string;
  startMs: number;
  endMs: number;
  speed: number;
  zoomMode: ZoomMode;
  transitionOut: TransitionMode;
  hasAudio: boolean;
  ttsAudioPath?: string | null;
}

export async function exportMergedKeepSegments(
  params: {
    segments: MergedKeepSegmentInput[];
    aspectRatio: AspectRatioId;
    resolution: '720p' | '1080p';
    mergeKeepSegments: boolean;
    fastCopy: boolean;
  },
  options?: {
    onProgress?: (progress: number, message?: string) => void;
    abortSignal?: AbortSignal;
  }
): Promise<OriginalSegmentExportResult> {
  const validSegments = params.segments.filter(
    (s) => s.originalUri.trim().length > 0 && s.endMs > s.startMs
  );
  if (validSegments.length === 0) {
    throw new Error('Tidak ada segmen Keep yang valid untuk digabung dan diekspor.');
  }

  const targetSegments = params.mergeKeepSegments ? validSegments : [validSegments[0]];

  if (isNativeAndroid()) {
    let listener: PluginListenerHandle | undefined;
    try {
      if (options?.onProgress) {
        listener = await VideoEditorNative.addListener('exportProgress', (ev) => {
          options.onProgress?.(ev.progress ?? 0, ev.message);
        });
      }
      const res = await VideoEditorNative.exportMergedKeepSegments({
        segments: targetSegments.map((s) => ({
          id: s.id,
          title: s.title,
          originalUri: s.originalUri,
          startMs: Math.round(s.startMs),
          endMs: Math.round(s.endMs),
          speed: Number.isFinite(s.speed) ? s.speed : 1.0,
          zoomMode: s.zoomMode,
          transitionOut: s.transitionOut,
          hasAudio: s.hasAudio,
          ttsAudioPath:
            s.ttsAudioPath && !s.ttsAudioPath.startsWith('browser-tts://')
              ? s.ttsAudioPath
              : null,
        })),
        aspectRatio: params.aspectRatio,
        resolution: params.resolution,
        mergeKeepSegments: params.mergeKeepSegments,
        fastCopy: params.fastCopy,
      });
      return {
        ...res,
        playableUrl: Capacitor.convertFileSrc(res.outputPath),
      };
    } finally {
      if (listener) {
        await listener.remove();
      }
    }
  }

  // Fallback Browser Preview: multi-video + speed + zoomMode + transitionOut
  const uniqueUris = Array.from(new Set(targetSegments.map((s) => s.originalUri)));
  const videoMap = new Map<string, HTMLVideoElement>();

  options?.onProgress?.(5, 'Memuat video asli sumber untuk penggabungan...');
  for (const uri of uniqueUris) {
    const vid = document.createElement('video');
    vid.src = uri;
    vid.muted = true;
    vid.playsInline = true;
    await new Promise<void>((resolve, reject) => {
      vid.onloadeddata = () => resolve();
      vid.onerror = () => reject(new Error(`Gagal memuat video sumber: ${uri}`));
    });
    videoMap.set(uri, vid);
  }

  const targetDims = resolveDimensions(params.resolution, params.aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = targetDims.width;
  canvas.height = targetDims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context tidak tersedia.');
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: params.resolution === '1080p' ? 5_200_000 : 2_800_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('MediaRecorder gagal merekam gabungan video.'));
  });

  recorder.start(200);
  const stepSec = 1 / 24;
  const effectiveDurationMs = targetSegments.reduce(
    (acc, s) => acc + Math.round((s.endMs - s.startMs) / Math.max(0.25, s.speed || 1)),
    0
  );
  const totalFramesAll = Math.max(
    1,
    targetSegments.reduce((acc, s) => {
      const effSec = (s.endMs - s.startMs) / 1000 / Math.max(0.25, s.speed || 1);
      return acc + Math.max(1, Math.round(effSec / stepSec));
    }, 0)
  );
  let renderedFrames = 0;

  try {
    for (let idx = 0; idx < targetSegments.length; idx++) {
      const seg = targetSegments[idx];
      const video = videoMap.get(seg.originalUri)!;
      const srcW = video.videoWidth || 1280;
      const srcH = video.videoHeight || 720;
      const speed = Math.max(0.25, Math.min(4.0, seg.speed || 1));
      const startSec = seg.startMs / 1000;
      const endSec = seg.endMs / 1000;
      const effSec = Math.max(0.2, (endSec - startSec) / speed);
      const segFrames = Math.max(1, Math.round(effSec / stepSec));
      const hasNext = idx < targetSegments.length - 1;

      for (let f = 0; f < segFrames; f++) {
        if (options?.abortSignal?.aborted) {
          recorder.stop();
          throw new Error('Ekspor gabungan dibatalkan.');
        }

        const localProgress = segFrames > 1 ? f / (segFrames - 1) : 1;
        const targetTime = Math.min(endSec, startSec + f * stepSec * speed);
        video.currentTime = targetTime;

        await new Promise<void>((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          setTimeout(() => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          }, 85);
        });

        let scale = 1;
        if (seg.zoomMode === 'zoom_in') {
          scale = 1 + 0.22 * localProgress;
        } else if (seg.zoomMode === 'zoom_out') {
          scale = 1.22 - 0.22 * localProgress;
        } else if (seg.zoomMode === 'focus_center') {
          scale = 1.25;
        }

        const exitThreshold = 0.82;
        const exitProgress =
          hasNext && localProgress > exitThreshold
            ? Math.min(1, (localProgress - exitThreshold) / (1 - exitThreshold))
            : 0;

        ctx.save();
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (seg.transitionOut === 'fade' && exitProgress > 0) {
          ctx.globalAlpha = Math.max(0, 1 - exitProgress);
        } else if (seg.transitionOut === 'slide' && exitProgress > 0) {
          ctx.translate(-canvas.width * exitProgress, 0);
        }

        drawCoverImage(ctx, video, srcW, srcH, canvas.width, canvas.height, scale);
        ctx.restore();

        renderedFrames++;
        const pct = Math.min(98, Math.round((renderedFrames / totalFramesAll) * 100));
        options?.onProgress?.(
          pct,
          `Merender segmen ${idx + 1}/${targetSegments.length}: ${seg.title} (${speed}x)...`
        );
        await new Promise((r) => setTimeout(r, 35));
      }
    }

    recorder.stop();
    const blob = await done;
    options?.onProgress?.(100, 'Ekspor gabungan selesai');

    const fileName = `VideoQu_Final_${params.resolution}_${Date.now()}.webm`;
    const blobUrl = URL.createObjectURL(blob);

    return {
      outputUri: blobUrl,
      outputPath: fileName,
      playableUrl: blobUrl,
      fileName,
      sizeBytes: blob.size,
      durationMs: effectiveDurationMs,
      modeUsed: `browser-merge-${params.resolution}-${params.aspectRatio}`,
    };
  } catch (err) {
    if (recorder.state !== 'inactive') recorder.stop();
    throw err;
  }
}

export async function cleanupProxies(proxyPaths: string[]): Promise<CleanupProxiesResult> {
  if (isNativeAndroid()) {
    return VideoEditorNative.cleanupProxies({ proxyPaths });
  }

  let deletedCount = 0;
  for (const path of proxyPaths) {
    if (path.startsWith('blob:')) {
      URL.revokeObjectURL(path);
      deletedCount++;
    }
  }
  return { deletedCount, freedBytes: 0 };
}

export async function speakNarration(
  text: string,
  rate = 1.0,
  pitch = 1.0
): Promise<{ started: boolean; utteranceId: string }> {
  const clean = text.trim();
  if (!clean) {
    throw new Error('Teks narasi tidak boleh kosong.');
  }

  if (isNativeAndroid()) {
    return VideoEditorNative.speakNarration({ text: clean, rate, pitch });
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'id-ID';
    utterance.rate = Math.min(2, Math.max(0.5, rate));
    utterance.pitch = Math.min(2, Math.max(0.5, pitch));
    window.speechSynthesis.speak(utterance);
    return { started: true, utteranceId: `web-tts-${Date.now()}` };
  }

  throw new Error('Text-to-Speech tidak tersedia di browser ini.');
}

export async function stopNarration(): Promise<void> {
  if (isNativeAndroid()) {
    await VideoEditorNative.stopNarration();
    return;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function synthesizeNarrationToFile(
  text: string,
  rate = 1.0,
  pitch = 1.0
): Promise<TtsSynthResult> {
  const clean = text.trim();
  if (!clean) {
    throw new Error('Teks narasi tidak boleh kosong.');
  }

  if (isNativeAndroid()) {
    const res = await VideoEditorNative.synthesizeNarrationToFile({ text: clean, rate, pitch });
    return {
      audioFilePath: res.audioFilePath,
      playableUrl: Capacitor.convertFileSrc(res.audioFilePath),
      fileName: res.fileName,
      sizeBytes: res.sizeBytes,
      isBrowserSimulated: false,
    };
  }

  // Di browser preview, Web SpeechSynthesis tidak menghasilkan file WAV langsung.
  // Kita jalankan preview suara langsung agar user bisa mendengar hasil narasi sebelum di APK.
  await speakNarration(clean, rate, pitch);
  return {
    audioFilePath: null,
    playableUrl: null,
    fileName: `tts_preview_${Date.now()}.wav`,
    sizeBytes: 0,
    isBrowserSimulated: true,
  };
}

export async function probeBrowserVideo(file: File): Promise<MediaAsset> {
  const srcUrl = URL.createObjectURL(file);

  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = srcUrl;

    const cleanup = () => {
      video.removeAttribute('src');
    };

    video.onloadedmetadata = () => {
      const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;

      const seekTarget = Math.min(0.4, durationSec / 3);
      video.currentTime = seekTarget;

      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 180;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          }
          const thumbnailUrl = canvas.toDataURL('image/jpeg', 0.8);
          cleanup();
          resolve({
            id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            sourceType: 'file',
            srcUrl,
            thumbnailUrl,
            durationSec: Number(durationSec.toFixed(2)),
            width,
            height,
          });
        } catch {
          cleanup();
          resolve({
            id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            sourceType: 'file',
            srcUrl,
            thumbnailUrl: '',
            durationSec: Number(durationSec.toFixed(2)),
            width,
            height,
          });
        }
      };
    };

    video.onerror = () => {
      URL.revokeObjectURL(srcUrl);
      reject(new Error('Format video tidak dapat dibaca oleh browser.'));
    };
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  destWidth: number,
  destHeight: number,
  scaleFactor = 1
) {
  const srcRatio = srcWidth / Math.max(1, srcHeight);
  const destRatio = destWidth / Math.max(1, destHeight);

  let drawW = destWidth;
  let drawH = destHeight;

  if (srcRatio > destRatio) {
    drawH = destHeight * scaleFactor;
    drawW = drawH * srcRatio;
  } else {
    drawW = destWidth * scaleFactor;
    drawH = drawW / srcRatio;
  }

  const offsetX = (destWidth - drawW) / 2;
  const offsetY = (destHeight - drawH) / 2;
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
}

function drawOverlays(
  ctx: CanvasRenderingContext2D,
  overlays: TextOverlay[],
  currentTimeSec: number,
  width: number,
  height: number
) {
  for (const overlay of overlays) {
    if (currentTimeSec < overlay.startSec || currentTimeSec > overlay.endSec) continue;
    if (!overlay.text.trim()) continue;

    const scaledFont = Math.round((overlay.fontSize / 24) * (height * 0.045));
    ctx.save();
    ctx.font = `700 ${scaledFont}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const x = (overlay.xPercent / 100) * width;
    const y = (overlay.yPercent / 100) * height;
    const metrics = ctx.measureText(overlay.text);
    const padX = scaledFont * 0.65;
    const padY = scaledFont * 0.4;

    if (overlay.hasBackdrop) {
      ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
      const boxW = metrics.width + padX * 2;
      const boxH = scaledFont + padY * 2;
      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, 10);
      ctx.fill();
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
    }

    ctx.fillStyle = overlay.color;
    ctx.fillText(overlay.text, x, y);
    ctx.restore();
  }
}

export async function exportTimelineVideo(
  clips: TimelineClip[],
  textOverlays: TextOverlay[],
  settings: ExportSettings,
  onProgress: (percent: number) => void,
  abortSignal?: AbortSignal
): Promise<ExportResultInfo> {
  if (clips.length === 0) {
    throw new Error('Timeline kosong. Tambahkan minimal 1 klip video.');
  }

  const nativeClips = clips.filter((c) => Boolean(c.nativeUri));
  if (isNativeAndroid() && nativeClips.length === clips.length) {
    let listenerHandle: PluginListenerHandle | undefined;
    try {
      listenerHandle = await VideoEditorNative.addListener('exportProgress', (data) => {
        onProgress(data.progress ?? 0);
      });
      const outputFileName = `VideoQu_${Date.now()}.mp4`;
      const res = await VideoEditorNative.exportVideo({
        clips: nativeClips.map((c) => ({
          uri: c.nativeUri || c.srcUrl,
          trimStartMs: Math.round(c.trimStartSec * 1000),
          trimEndMs: Math.round(c.trimEndSec * 1000),
          filter: c.filter,
          brightness: c.brightness,
          contrast: c.contrast,
          muted: c.muted,
        })),
        resolution: settings.resolution,
        aspectRatio: settings.aspectRatio,
        outputFileName,
      });

      return {
        outputPath: res.outputPath,
        fileName: res.fileName,
        sizeBytes: res.sizeBytes,
        engineUsed: 'Kotlin + Media3 Transformer',
      };
    } finally {
      if (listenerHandle) {
        await listenerHandle.remove();
      }
    }
  }

  const { width, height } = resolveDimensions(settings.resolution, settings.aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context tidak tersedia.');
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const stream = canvas.captureStream(settings.fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: settings.resolution === '1080p' ? 5_500_000 : 2_800_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const totalDuration = Math.max(0.5, getTotalTimelineDuration(clips));
  let elapsedGlobal = 0;

  const loadedImages = new Map<string, HTMLImageElement>();
  const loadedVideos = new Map<string, HTMLVideoElement>();

  for (const clip of clips) {
    if (clip.sourceType === 'sample' && !loadedImages.has(clip.srcUrl)) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = clip.srcUrl;
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error(`Gagal memuat aset ${clip.name}`));
      });
      loadedImages.set(clip.srcUrl, img);
    } else if (clip.sourceType === 'file' && !loadedVideos.has(clip.id)) {
      const vid = document.createElement('video');
      vid.src = clip.srcUrl;
      vid.muted = true;
      vid.playsInline = true;
      await new Promise<void>((res, rej) => {
        vid.onloadeddata = () => res();
        vid.onerror = () => rej(new Error(`Gagal memuat video ${clip.name}`));
      });
      loadedVideos.set(clip.id, vid);
    }
  }

  const recordingDone = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('Gagal merekam stream video.'));
  });

  recorder.start(250);

  const frameStepSec = 1 / Math.min(30, settings.fps);

  try {
    for (const clip of clips) {
      const clipDuration = getClipEffectiveDuration(clip);
      const framesCount = Math.max(1, Math.round(clipDuration / frameStepSec));
      const filterStr = buildCssFilter(clip);

      for (let f = 0; f < framesCount; f++) {
        if (abortSignal?.aborted) {
          recorder.stop();
          throw new Error('Ekspor dibatalkan.');
        }

        const localProgress = f / framesCount;
        const timelineTime = elapsedGlobal + f * frameStepSec;

        ctx.save();
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, width, height);
        ctx.filter = filterStr;

        if (clip.sourceType === 'sample') {
          const img = loadedImages.get(clip.srcUrl);
          if (img) {
            const zoom = 1 + localProgress * 0.08;
            drawCoverImage(ctx, img, img.naturalWidth, img.naturalHeight, width, height, zoom);
          }
        } else {
          const vid = loadedVideos.get(clip.id);
          if (vid) {
            const targetTime = Math.min(
              clip.trimEndSec,
              clip.trimStartSec + f * frameStepSec * clip.speed
            );
            vid.currentTime = targetTime;
            await new Promise<void>((res) => {
              const onSeeked = () => {
                vid.removeEventListener('seeked', onSeeked);
                res();
              };
              vid.addEventListener('seeked', onSeeked);
              setTimeout(() => {
                vid.removeEventListener('seeked', onSeeked);
                res();
              }, 80);
            });
            drawCoverImage(ctx, vid, vid.videoWidth || 1280, vid.videoHeight || 720, width, height, 1);
          }
        }
        ctx.restore();

        drawOverlays(ctx, textOverlays, timelineTime, width, height);

        const percent = Math.min(98, Math.round(((timelineTime + frameStepSec) / totalDuration) * 100));
        onProgress(percent);

        await new Promise((r) => setTimeout(r, Math.round(frameStepSec * 1000)));
      }

      elapsedGlobal += clipDuration;
    }

    recorder.stop();
    const blob = await recordingDone;
    onProgress(100);

    return {
      blobUrl: URL.createObjectURL(blob),
      fileName: `VideoQu_${settings.resolution}_${Date.now()}.webm`,
      sizeBytes: blob.size,
      engineUsed: 'Web Canvas Renderer',
    };
  } catch (err) {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    throw err;
  }
}
