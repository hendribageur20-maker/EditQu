import React, { useRef } from 'react';
import { Plus, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import { FILTER_PRESETS } from '../../data/starterMedia';
import {
  EditorTab,
  MediaAsset,
  TextOverlay,
  TimelineClip,
  VideoFilterId,
} from '../../types';

interface InspectorPanelProps {
  activeTab: EditorTab;
  mediaLibrary: MediaAsset[];
  selectedClip: TimelineClip | null;
  selectedOverlay: TextOverlay | null;
  textOverlays: TextOverlay[];
  totalDurationSec: number;
  currentTimeSec: number;
  isImporting: boolean;
  onImportFiles: (files: FileList) => void;
  onAddMediaToTimeline: (asset: MediaAsset) => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onAddTextOverlay: () => void;
  onSelectOverlay: (overlayId: string) => void;
  onUpdateOverlay: (overlayId: string, patch: Partial<TextOverlay>) => void;
  onDeleteOverlay: (overlayId: string) => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2];
const COLOR_SWATCHES = ['#ffffff', '#fbbf24', '#f43f5e', '#38bdf8', '#a3e635'];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  activeTab,
  mediaLibrary,
  selectedClip,
  selectedOverlay,
  textOverlays,
  totalDurationSec,
  isImporting,
  onImportFiles,
  onAddMediaToTimeline,
  onUpdateClip,
  onAddTextOverlay,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <aside className="w-full lg:w-[340px] xl:w-[370px] bg-zinc-900 border-t lg:border-t-0 lg:border-l border-zinc-800 flex flex-col shrink-0 overflow-y-auto max-h-[34vh] lg:max-h-none">
      <div className="p-4 space-y-5">
        {activeTab === 'media' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-100">Pustaka Media</h2>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isImporting}
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isImporting ? 'Memuat...' : 'Impor Video'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onImportFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-3">
              {mediaLibrary.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => onAddMediaToTimeline(asset)}
                  className="group text-left rounded-xl bg-zinc-950 border border-zinc-800 hover:border-amber-500/70 overflow-hidden transition-colors cursor-pointer"
                >
                  <div className="relative aspect-video bg-zinc-800 overflow-hidden">
                    {asset.thumbnailUrl ? (
                      <img
                        src={asset.thumbnailUrl}
                        alt={asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-800" />
                    )}
                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <span className="px-2.5 py-1 rounded-md bg-amber-500 text-zinc-950 text-[11px] font-semibold flex items-center gap-1">
                        <Plus className="w-3 h-3" />
                        Tambah
                      </span>
                    </div>
                  </div>
                  <div className="p-2.5">
                    <p className="text-xs font-medium text-zinc-100 truncate">{asset.name}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5 font-timecode tabular-nums">
                      {asset.durationSec.toFixed(1)}d · {asset.width}x{asset.height}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'timeline' && (
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-zinc-100">Pengaturan Klip</h2>
            {selectedClip ? (
              <div className="space-y-4">
                <div className="text-xs text-zinc-400">
                  <span className="text-zinc-200 font-medium">{selectedClip.name}</span>
                  <span className="mx-1.5">·</span>
                  <span className="font-timecode tabular-nums">
                    Total {selectedClip.totalDurationSec.toFixed(1)}d
                  </span>
                </div>

                {/* Trim Start */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300">Potong Awal (Trim In)</span>
                    <span className="font-timecode text-amber-400 tabular-nums">
                      {selectedClip.trimStartSec.toFixed(1)}d
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, selectedClip.trimEndSec - 0.5)}
                    step={0.1}
                    value={selectedClip.trimStartSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        trimStartSec: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>

                {/* Trim End */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300">Potong Akhir (Trim Out)</span>
                    <span className="font-timecode text-amber-400 tabular-nums">
                      {selectedClip.trimEndSec.toFixed(1)}d
                    </span>
                  </div>
                  <input
                    type="range"
                    min={Math.min(selectedClip.totalDurationSec, selectedClip.trimStartSec + 0.5)}
                    max={selectedClip.totalDurationSec}
                    step={0.1}
                    value={selectedClip.trimEndSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        trimEndSec: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>

                {/* Speed Controls */}
                <div className="space-y-2">
                  <span className="block text-xs text-zinc-300">Kecepatan Putar</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onUpdateClip(selectedClip.id, { speed: spd })}
                        className={`min-h-[40px] rounded-lg text-xs font-timecode font-semibold cursor-pointer transition-colors ${
                          selectedClip.speed === spd
                            ? 'bg-amber-500 text-zinc-950'
                            : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* Audio Volume */}
                <div className="space-y-1.5 pt-1 border-t border-zinc-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 flex items-center gap-1.5">
                      {selectedClip.muted ? (
                        <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                      Volume Audio
                    </span>
                    <span className="font-timecode text-zinc-400 tabular-nums">
                      {selectedClip.muted ? 'Bisukan' : `${selectedClip.volume}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    disabled={selectedClip.muted}
                    value={selectedClip.volume}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { volume: Number(e.target.value) })
                    }
                    className="w-full accent-amber-500 cursor-pointer disabled:opacity-40"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Pilih salah satu klip di timeline untuk mengatur trim, kecepatan, dan volume.
              </p>
            )}
          </div>
        )}

        {activeTab === 'filter' && (
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-zinc-100">Filter & Warna</h2>
            {selectedClip ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {FILTER_PRESETS.map((preset) => {
                    const active = selectedClip.filter === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(selectedClip.id, { filter: preset.id as VideoFilterId })
                        }
                        className={`rounded-xl overflow-hidden border text-center cursor-pointer transition-colors ${
                          active
                            ? 'border-amber-400 bg-zinc-800'
                            : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                        }`}
                      >
                        <div className="aspect-video overflow-hidden bg-zinc-900">
                          {selectedClip.thumbnailUrl && (
                            <img
                              src={selectedClip.thumbnailUrl}
                              alt={preset.label}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                              style={{ filter: preset.previewFilter }}
                            />
                          )}
                        </div>
                        <span
                          className={`block py-1.5 text-[11px] font-medium ${
                            active ? 'text-amber-400' : 'text-zinc-300'
                          }`}
                        >
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Fine-Tune Color Sliders */}
                <div className="space-y-3 pt-2 border-t border-zinc-800">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-300">Kecerahan</span>
                      <span className="font-timecode text-zinc-400 tabular-nums">
                        {Math.round(selectedClip.brightness * 100)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.4}
                      max={0.4}
                      step={0.05}
                      value={selectedClip.brightness}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, { brightness: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-300">Kontras</span>
                      <span className="font-timecode text-zinc-400 tabular-nums">
                        {Math.round(selectedClip.contrast * 100)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.4}
                      max={0.4}
                      step={0.05}
                      value={selectedClip.contrast}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, { contrast: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-300">Saturasi</span>
                      <span className="font-timecode text-zinc-400 tabular-nums">
                        {Math.round(selectedClip.saturation * 100)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.5}
                      max={0.5}
                      step={0.05}
                      value={selectedClip.saturation}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, { saturation: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-zinc-500">
                Pilih klip pada timeline untuk menerapkan preset warna dan koreksi pencahayaan.
              </p>
            )}
          </div>
        )}

        {activeTab === 'teks' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-100">Teks & Judul</h2>
              <button
                type="button"
                onClick={onAddTextOverlay}
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Teks</span>
              </button>
            </div>

            {textOverlays.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {textOverlays.map((ov) => (
                  <button
                    key={ov.id}
                    type="button"
                    onClick={() => onSelectOverlay(ov.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium max-w-[140px] truncate cursor-pointer ${
                      selectedOverlay?.id === ov.id
                        ? 'bg-zinc-800 text-amber-400 border border-amber-500/60'
                        : 'bg-zinc-950 text-zinc-300 border border-zinc-800'
                    }`}
                  >
                    {ov.text || 'Teks Kosong'}
                  </button>
                ))}
              </div>
            )}

            {selectedOverlay ? (
              <div className="space-y-3.5 pt-2 border-t border-zinc-800">
                <div>
                  <label className="block text-xs text-zinc-300 mb-1.5">Isi Teks</label>
                  <input
                    type="text"
                    value={selectedOverlay.text}
                    onChange={(e) =>
                      onUpdateOverlay(selectedOverlay.id, { text: e.target.value })
                    }
                    placeholder="Tulis judul atau subtitle..."
                    className="w-full min-h-[42px] px-3 rounded-lg bg-zinc-950 border border-zinc-800 focus:border-amber-500 outline-none text-sm text-zinc-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-400">Mulai</span>
                      <span className="font-timecode text-zinc-200 tabular-nums">
                        {selectedOverlay.startSec.toFixed(1)}d
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.5, selectedOverlay.endSec - 0.3)}
                      step={0.1}
                      value={selectedOverlay.startSec}
                      onChange={(e) =>
                        onUpdateOverlay(selectedOverlay.id, {
                          startSec: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-400">Selesai</span>
                      <span className="font-timecode text-zinc-200 tabular-nums">
                        {selectedOverlay.endSec.toFixed(1)}d
                      </span>
                    </div>
                    <input
                      type="range"
                      min={selectedOverlay.startSec + 0.3}
                      max={Math.max(1, totalDurationSec)}
                      step={0.1}
                      value={selectedOverlay.endSec}
                      onChange={(e) =>
                        onUpdateOverlay(selectedOverlay.id, {
                          endSec: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <span className="text-xs text-zinc-400">Posisi Vertikal</span>
                    <input
                      type="range"
                      min={15}
                      max={88}
                      step={1}
                      value={selectedOverlay.yPercent}
                      onChange={(e) =>
                        onUpdateOverlay(selectedOverlay.id, {
                          yPercent: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-zinc-400">Ukuran Huruf</span>
                    <input
                      type="range"
                      min={18}
                      max={52}
                      step={2}
                      value={selectedOverlay.fontSize}
                      onChange={(e) =>
                        onUpdateOverlay(selectedOverlay.id, {
                          fontSize: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    {COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdateOverlay(selectedOverlay.id, { color: hex })}
                        aria-label={`Pilih warna ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`w-7 h-7 rounded-full cursor-pointer border-2 ${
                          selectedOverlay.color === hex ? 'border-amber-400 scale-110' : 'border-zinc-700'
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateOverlay(selectedOverlay.id, {
                        hasBackdrop: !selectedOverlay.hasBackdrop,
                      })
                    }
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer ${
                      selectedOverlay.hasBackdrop
                        ? 'bg-zinc-800 text-amber-400 border border-amber-500/60'
                        : 'bg-zinc-950 text-zinc-400 border border-zinc-800'
                    }`}
                  >
                    Latar Gelap
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteOverlay(selectedOverlay.id)}
                  className="w-full min-h-[40px] rounded-lg bg-zinc-950 hover:bg-rose-950/70 border border-zinc-800 text-rose-400 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Teks Ini</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Tekan tombol Tambah Teks untuk menyisipkan judul pada posisi playhead saat ini.
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
