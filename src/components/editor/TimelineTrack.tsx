import React, { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Scissors,
  Trash2,
  Type,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TextOverlay, TimelineClip } from '../../types';
import { formatTimecode, getClipEffectiveDuration } from '../../services/videoEngine';

interface TimelineTrackProps {
  clips: TimelineClip[];
  textOverlays: TextOverlay[];
  selectedClipId: string | null;
  selectedOverlayId: string | null;
  currentTimeSec: number;
  totalDurationSec: number;
  onSelectClip: (clipId: string) => void;
  onSelectOverlay: (overlayId: string) => void;
  onSeek: (timeSec: number) => void;
  onMoveClip: (clipId: string, direction: -1 | 1) => void;
  onSplitClip: () => void;
  onDuplicateClip: (clipId: string) => void;
  onToggleMuteClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
}

export const TimelineTrack: React.FC<TimelineTrackProps> = ({
  clips,
  textOverlays,
  selectedClipId,
  selectedOverlayId,
  currentTimeSec,
  totalDurationSec,
  onSelectClip,
  onSelectOverlay,
  onSeek,
  onMoveClip,
  onSplitClip,
  onDuplicateClip,
  onToggleMuteClip,
  onDeleteClip,
}) => {
  const trackContainerRef = useRef<HTMLDivElement | null>(null);
  const safeTotal = Math.max(1, totalDurationSec);
  const playheadPercent = Math.min(100, Math.max(0, (currentTimeSec / safeTotal) * 100));

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;
  const selectedClipIndex = clips.findIndex((c) => c.id === selectedClipId);

  const handleRulerPointer = (clientX: number) => {
    const el = trackContainerRef.current;
    if (!el || totalDurationSec <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Number((ratio * totalDurationSec).toFixed(2)));
  };

  const tickMarks = Array.from({ length: 6 }, (_, i) => (safeTotal / 5) * i);

  return (
    <section className="bg-zinc-900 border-t border-zinc-800 flex flex-col shrink-0">
      {/* Selected Clip Quick Actions */}
      <div className="px-4 py-2 border-b border-zinc-800/80 flex items-center justify-between gap-3 overflow-x-auto">
        <div className="flex items-center gap-2 text-xs text-zinc-400 whitespace-nowrap shrink-0">
          {selectedClip ? (
            <>
              <span className="font-semibold text-zinc-200 max-w-[140px] truncate">
                {selectedClip.name}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-timecode tabular-nums">
                {getClipEffectiveDuration(selectedClip).toFixed(1)}d
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-timecode tabular-nums">{selectedClip.speed}x</span>
            </>
          ) : (
            <span>Ketuk klip di timeline untuk mengedit</span>
          )}
        </div>

        {selectedClip && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onMoveClip(selectedClip.id, -1)}
              disabled={selectedClipIndex <= 0}
              aria-label="Geser klip ke kiri"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onMoveClip(selectedClip.id, 1)}
              disabled={selectedClipIndex >= clips.length - 1}
              aria-label="Geser klip ke kanan"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSplitClip}
              title="Potong di playhead"
              className="min-h-[38px] px-2.5 flex items-center gap-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Potong</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleMuteClip(selectedClip.id)}
              aria-label={selectedClip.muted ? 'Aktifkan suara' : 'Bisukan klip'}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
            >
              {selectedClip.muted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-zinc-200" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onDuplicateClip(selectedClip.id)}
              aria-label="Duplikat klip"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteClip(selectedClip.id)}
              aria-label="Hapus klip"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-zinc-800 hover:bg-rose-950 text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Multi-Track Canvas */}
      <div className="px-4 py-3 select-none">
        <div ref={trackContainerRef} className="relative">
          {/* Interactive Ruler */}
          <div
            onClick={(e) => handleRulerPointer(e.clientX)}
            className="h-6 flex items-center justify-between text-[11px] font-timecode text-zinc-500 border-b border-zinc-800 mb-2 cursor-pointer"
          >
            {tickMarks.map((tick, idx) => (
              <span key={idx} className="tabular-nums">
                {formatTimecode(tick)}
              </span>
            ))}
          </div>

          {/* Track V1: Video Clips */}
          <div className="mb-2">
            <div className="flex h-16 rounded-xl bg-zinc-950 border border-zinc-800/90 overflow-hidden p-1 gap-1">
              {clips.length > 0 ? (
                clips.map((clip) => {
                  const dur = getClipEffectiveDuration(clip);
                  const widthPct = (dur / safeTotal) * 100;
                  const isSelected = clip.id === selectedClipId;
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => onSelectClip(clip.id)}
                      style={{ width: `${Math.max(8, widthPct)}%` }}
                      className={`relative h-full rounded-lg overflow-hidden text-left transition-all cursor-pointer shrink-0 ${
                        isSelected
                          ? 'ring-2 ring-amber-400'
                          : 'ring-1 ring-zinc-700/70 hover:ring-zinc-500'
                      }`}
                    >
                      {clip.thumbnailUrl ? (
                        <img
                          src={clip.thumbnailUrl}
                          alt={clip.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-80"
                        />
                      ) : (
                        <div className="w-full h-full bg-zinc-800" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent p-1.5 flex flex-col justify-end">
                        <span className="text-[11px] font-medium text-white truncate leading-tight">
                          {clip.name}
                        </span>
                        <span className="text-[10px] font-timecode text-zinc-300 tabular-nums">
                          {dur.toFixed(1)}d
                        </span>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="w-full flex items-center justify-center text-xs text-zinc-600">
                  Track Video Kosong
                </div>
              )}
            </div>
          </div>

          {/* Track T1: Text Overlays */}
          <div className="relative h-9 rounded-lg bg-zinc-950 border border-zinc-800/80 overflow-hidden">
            {textOverlays.length > 0 ? (
              textOverlays.map((overlay) => {
                const leftPct = Math.min(95, Math.max(0, (overlay.startSec / safeTotal) * 100));
                const spanSec = Math.max(0.4, overlay.endSec - overlay.startSec);
                const widthPct = Math.min(100 - leftPct, (spanSec / safeTotal) * 100);
                const isSelected = overlay.id === selectedOverlayId;
                return (
                  <button
                    key={overlay.id}
                    type="button"
                    onClick={() => onSelectOverlay(overlay.id)}
                    style={{ left: `${leftPct}%`, width: `${Math.max(8, widthPct)}%` }}
                    className={`absolute top-1 bottom-1 px-2 rounded-md flex items-center gap-1.5 text-xs font-medium truncate cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    }`}
                  >
                    <Type className="w-3 h-3 shrink-0" />
                    <span className="truncate">{overlay.text}</span>
                  </button>
                );
              })
            ) : (
              <div className="h-full flex items-center px-3 text-[11px] text-zinc-600">
                Track Teks (Tambah lewat tab Teks)
              </div>
            )}
          </div>

          {/* Amber Playhead Line */}
          {clips.length > 0 && (
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-amber-400 z-20"
              style={{ left: `${playheadPercent}%` }}
            >
              <div className="w-2.5 h-2.5 -ml-[4px] -mt-0.5 rounded-full bg-amber-400" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
