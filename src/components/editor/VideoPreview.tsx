import React, { useEffect, useMemo, useRef } from 'react';
import { Film, Pause, Play, Scissors, SkipBack } from 'lucide-react';
import { AspectRatioId, TextOverlay, TimelineClip } from '../../types';
import { buildCssFilter, formatTimecode, getClipEffectiveDuration } from '../../services/videoEngine';

interface VideoPreviewProps {
  clips: TimelineClip[];
  textOverlays: TextOverlay[];
  currentTimeSec: number;
  totalDurationSec: number;
  isPlaying: boolean;
  aspectRatio: AspectRatioId;
  onTogglePlay: () => void;
  onSeekStart: () => void;
  onSplitAtPlayhead: () => void;
  onChangeAspectRatio: (ratio: AspectRatioId) => void;
}

const ASPECT_OPTIONS: AspectRatioId[] = ['16:9', '9:16', '1:1', '4:5'];

export const VideoPreview: React.FC<VideoPreviewProps> = ({
  clips,
  textOverlays,
  currentTimeSec,
  totalDurationSec,
  isPlaying,
  aspectRatio,
  onTogglePlay,
  onSeekStart,
  onSplitAtPlayhead,
  onChangeAspectRatio,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const activeSegment = useMemo(() => {
    let cursor = 0;
    for (const clip of clips) {
      const dur = getClipEffectiveDuration(clip);
      if (currentTimeSec >= cursor && currentTimeSec <= cursor + dur + 0.001) {
        const localElapsed = Math.max(0, currentTimeSec - cursor);
        const sourceOffset = clip.trimStartSec + localElapsed * clip.speed;
        const progress = Math.min(1, localElapsed / Math.max(0.1, dur));
        return { clip, sourceOffset, progress };
      }
      cursor += dur;
    }
    if (clips.length > 0) {
      const last = clips[clips.length - 1];
      return { clip: last, sourceOffset: last.trimEndSec, progress: 1 };
    }
    return null;
  }, [clips, currentTimeSec]);

  const activeOverlays = useMemo(() => {
    return textOverlays.filter(
      (item) => currentTimeSec >= item.startSec && currentTimeSec <= item.endSec && item.text.trim()
    );
  }, [textOverlays, currentTimeSec]);

  // Synchronize HTMLVideoElement for real local video files
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeSegment || activeSegment.clip.sourceType !== 'file') return;

    const clip = activeSegment.clip;
    vid.playbackRate = clip.speed;
    vid.muted = clip.muted;
    vid.volume = Math.min(1, Math.max(0, clip.volume / 100));

    if (Math.abs(vid.currentTime - activeSegment.sourceOffset) > 0.25) {
      vid.currentTime = Math.min(clip.trimEndSec, Math.max(clip.trimStartSec, activeSegment.sourceOffset));
    }

    if (isPlaying && vid.paused) {
      vid.play().catch(() => {});
    } else if (!isPlaying && !vid.paused) {
      vid.pause();
    }
  }, [activeSegment, isPlaying]);

  const aspectBoxClass = useMemo(() => {
    switch (aspectRatio) {
      case '9:16':
        return 'aspect-[9/16] h-full max-h-[340px] lg:max-h-[430px] w-auto';
      case '1:1':
        return 'aspect-square h-full max-h-[320px] lg:max-h-[410px] w-auto';
      case '4:5':
        return 'aspect-[4/5] h-full max-h-[330px] lg:max-h-[420px] w-auto';
      case '16:9':
      default:
        return 'aspect-video w-full max-w-[740px] max-h-[340px] lg:max-h-[430px]';
    }
  }, [aspectRatio]);

  return (
    <section className="flex flex-col flex-1 min-h-0 bg-zinc-950">
      {/* Preview Canvas Area */}
      <div className="flex-1 min-h-[210px] flex items-center justify-center p-3 sm:p-5 overflow-hidden bg-zinc-950">
        <div
          className={`relative bg-black rounded-xl overflow-hidden border border-zinc-800 shadow-2xl flex items-center justify-center ${aspectBoxClass}`}
        >
          {activeSegment ? (
            <>
              {activeSegment.clip.sourceType === 'file' ? (
                <video
                  ref={videoRef}
                  src={activeSegment.clip.srcUrl}
                  playsInline
                  className="w-full h-full object-cover"
                  style={{ filter: buildCssFilter(activeSegment.clip) }}
                />
              ) : (
                <div className="w-full h-full overflow-hidden bg-zinc-900 relative">
                  <img
                    src={activeSegment.clip.srcUrl}
                    alt={activeSegment.clip.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover will-change-transform"
                    style={{
                      filter: buildCssFilter(activeSegment.clip),
                      transform: `scale(${1 + activeSegment.progress * 0.08})`,
                    }}
                  />
                </div>
              )}

              {/* Subtle bottom scrim for overlay legibility if needed */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />

              {/* Text Overlays */}
              {activeOverlays.map((overlay) => (
                <div
                  key={overlay.id}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg text-center font-bold max-w-[88%] break-words"
                  style={{
                    left: `${overlay.xPercent}%`,
                    top: `${overlay.yPercent}%`,
                    fontSize: `${Math.max(14, Math.round(overlay.fontSize * 0.72))}px`,
                    color: overlay.color,
                    backgroundColor: overlay.hasBackdrop ? 'rgba(9, 9, 11, 0.72)' : 'transparent',
                    textShadow: overlay.hasBackdrop ? 'none' : '0 2px 10px rgba(0,0,0,0.85)',
                  }}
                >
                  {overlay.text}
                </div>
              ))}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center text-center px-6 py-8 text-zinc-500">
              <Film className="w-10 h-10 mb-2 text-zinc-600" />
              <p className="text-sm font-medium text-zinc-300">Timeline Belum Memiliki Klip</p>
              <p className="text-xs text-zinc-500 mt-1">
                Buka tab Media untuk mengimpor video atau menambahkan klip awal.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Transport & Aspect Ratio Bar */}
      <div className="px-4 py-2.5 bg-zinc-900/80 border-y border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSeekStart}
            disabled={clips.length === 0}
            aria-label="Ke awal timeline"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={clips.length === 0}
            aria-label={isPlaying ? 'Jeda' : 'Putar'}
            className="min-h-[44px] min-w-[44px] px-4 flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs disabled:opacity-40 transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span className="hidden sm:inline">{isPlaying ? 'Jeda' : 'Putar'}</span>
          </button>

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            disabled={clips.length === 0}
            title="Potong klip tepat di posisi playhead"
            className="min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Scissors className="w-4 h-4 text-amber-400" />
            <span>Potong</span>
          </button>
        </div>

        {/* Timecode Readout */}
        <div className="font-timecode text-xs sm:text-sm text-zinc-200 tabular-nums">
          <span className="text-amber-400 font-bold">{formatTimecode(currentTimeSec)}</span>
          <span className="text-zinc-600 mx-1.5">/</span>
          <span className="text-zinc-400">{formatTimecode(totalDurationSec)}</span>
        </div>

        {/* Aspect Ratio Segmented Buttons */}
        <div className="flex items-center gap-1 p-1 bg-zinc-950 rounded-lg border border-zinc-800">
          {ASPECT_OPTIONS.map((ratio) => {
            const active = aspectRatio === ratio;
            return (
              <button
                key={ratio}
                type="button"
                onClick={() => onChangeAspectRatio(ratio)}
                className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-800 text-amber-400'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {ratio}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
