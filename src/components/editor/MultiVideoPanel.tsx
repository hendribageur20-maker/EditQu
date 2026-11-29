import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Film,
  FolderPlus,
  Loader2,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatBytes, formatTimecode } from '../../services/videoEngine';
import { ClipSource, VideoSegment } from '../../types';

interface MultiVideoPanelProps {
  clipSources: ClipSource[];
  clipsOrder: string[];
  activeClipId: string | null;
  segments: VideoSegment[];
  isPreparingProxy: boolean;
  onAddVideoClip: () => void;
  onSelectClip: (clipId: string) => void;
  onMoveClip: (clipId: string, direction: 'up' | 'down') => void;
  onRemoveClip: (clipId: string) => void;
  onAddSegmentForClip: (clipId: string) => void;
}

export const MultiVideoPanel: React.FC<MultiVideoPanelProps> = ({
  clipSources,
  clipsOrder,
  activeClipId,
  segments,
  isPreparingProxy,
  onAddVideoClip,
  onSelectClip,
  onMoveClip,
  onRemoveClip,
  onAddSegmentForClip,
}) => {
  const orderedClips = clipsOrder
    .map((id) => clipSources.find((c) => c.id === id))
    .filter((c): c is ClipSource => Boolean(c));

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-white">
            Daftar Sumber Video & Urutan Gabungan ({orderedClips.length})
          </div>
          <div className="text-[11px] text-zinc-400">
            Atur urutan klip dan segmen Keep yang ikut digabung dari file video asli.
          </div>
        </div>
        <button
          type="button"
          onClick={onAddVideoClip}
          disabled={isPreparingProxy}
          className="min-h-[38px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          {isPreparingProxy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <FolderPlus className="w-3.5 h-3.5" />
          )}
          <span>Tambah Video</span>
        </button>
      </div>

      {orderedClips.length === 0 ? (
        <div className="p-5 rounded-xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
          <Film className="w-7 h-7 text-zinc-600 mx-auto" />
          <div className="text-xs text-zinc-300 font-medium">
            Belum ada video yang dimuat
          </div>
          <p className="text-[11px] text-zinc-500 max-w-xs mx-auto">
            Tambahkan 1 atau beberapa video dari galeri untuk membuat proxy ringan dan menggabungkan
            segmen Keep secara berurutan.
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {orderedClips.map((clip, idx) => {
            const isActive = clip.id === activeClipId;
            const clipKeepCount = segments.filter(
              (s) => s.clipSourceId === clip.id && s.decision === 'keep'
            ).length;
            const clipTotalCount = segments.filter((s) => s.clipSourceId === clip.id).length;

            return (
              <div
                key={clip.id}
                onClick={() => onSelectClip(clip.id)}
                className={`p-3 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                  isActive
                    ? 'bg-zinc-800/90 border-amber-500/80'
                    : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-zinc-800 text-[11px] font-timecode font-bold text-amber-400 shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-semibold text-white truncate">
                        {clip.label}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400 font-timecode tabular-nums">
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        Proxy 480p
                      </span>
                      <span>· {formatTimecode(clip.durationMs / 1000)}</span>
                      <span>
                        · {clip.width}x{clip.height}
                      </span>
                      <span>· {formatBytes(clip.proxySizeBytes)}</span>
                      <span className="inline-flex items-center gap-1">
                        {clip.hasAudio ? (
                          <>
                            <Volume2 className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-300">Audio</span>
                          </>
                        ) : (
                          <>
                            <VolumeX className="w-3 h-3 text-zinc-500" />
                            <span className="text-zinc-500">Silent</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveClip(clip.id, 'up')}
                      title="Naikkan urutan klip"
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-800 text-zinc-300 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedClips.length - 1}
                      onClick={() => onMoveClip(clip.id, 'down')}
                      title="Turunkan urutan klip"
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-800 text-zinc-300 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveClip(clip.id)}
                      title="Hapus klip dari daftar"
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-zinc-900 hover:bg-rose-950 border border-zinc-800 text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div
                  className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2 text-[11px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-zinc-400 font-timecode tabular-nums">
                    {clipKeepCount}/{clipTotalCount} segmen Keep ikut hasil akhir
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddSegmentForClip(clip.id)}
                    className="min-h-[30px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-amber-400" />
                    <span>+ Segmen Klip Ini</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
