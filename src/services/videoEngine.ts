import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import {
  AspectRatioId,
  EngineStatus,
  ExportResultInfo,
  ExportSettings,
  MediaAsset,
  TextOverlay,
  TimelineClip,
} from '../types';

interface VideoEditorNativePlugin {
  getEngineInfo(): Promise<{
    engine: string;
    version: string;
    hardwareAccelerated: boolean;
    platform: string;
  }>;
  probeVideo(options: { uri: string }): Promise<{
    durationMs: number;
    width: number;
    height: number;
    rotation: number;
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
    eventName: 'exportProgress',
    listenerFunc: (data: { progress: number }) => void
  ): Promise<PluginListenerHandle>;
}

const VideoEditorNative = registerPlugin<VideoEditorNativePlugin>('VideoEditor');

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
  if (Capacitor.isNativePlatform()) {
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
    engineLabel: 'Web Canvas Renderer (Siap Bridge Kotlin)',
    hardwareAccelerated: false,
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
  if (Capacitor.isNativePlatform() && nativeClips.length === clips.length) {
    let listenerHandle: PluginListenerHandle | undefined;
    try {
      listenerHandle = await VideoEditorNative.addListener('exportProgress', (data) => {
        onProgress(data.progress);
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

  // Browser Web Canvas + MediaRecorder export (works seamlessly in Web Preview & local files)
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

  // Preload image/video elements per clip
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
