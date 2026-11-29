import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  GitMerge,
  Loader2,
  Plus,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { TEXT_STYLE_PRESETS } from '../../services/aiService';
import { formatBytes, formatTimecode } from '../../services/videoEngine';
import {
  AiClipRecommendation,
  ClipSource,
  ProxyPrepareResult,
  TextStylePresetId,
  TranscriptItem,
  TransitionMode,
  VideoSegment,
  WorkMode,
  ZoomMode,
} from '../../types';
import { MultiVideoPanel } from './MultiVideoPanel';

interface SegmentAiPanelProps {
  proxyData: ProxyPrepareResult | null;
  clipSources: ClipSource[];
  clipsOrder: string[];
  activeClipId: string | null;
  isPreparingProxy: boolean;
  onAddVideoClip: () => void;
  onSelectClip: (clipId: string) => void;
  onMoveClip: (clipId: string, direction: 'up' | 'down') => void;
  onRemoveClip: (clipId: string) => void;
  onAddSegmentForClip: (clipId: string) => void;
  workMode: WorkMode;
  onChangeWorkMode: (mode: WorkMode) => void;
  segments: VideoSegment[];
  selectedSegmentId: string | null;
  onSelectSegment: (id: string) => void;
  onAddSegment: () => void;
  onToggleDecision: (id: string) => void;
  onUpdateSegment: (id: string, patch: Partial<VideoSegment>) => void;
  onSplitSegment: (id: string) => void;
  onMergeNextSegment: (id: string) => void;
  onDeleteSegment: (id: string) => void;
  transcript: TranscriptItem[];
  aiRecommendations: AiClipRecommendation[];
  titleOptions: string[];
  isAnalyzingAi: boolean;
  aiError: string | null;
  aiWarning: string | null;
  onRunAiAnalysis: () => void;
  onUseSafeTemplate: () => void;
  onApplyRecommendation: (rec: AiClipRecommendation) => void;
  onApplyAllRecommendations: () => void;
  onSeekProxy: (ms: number) => void;
  ttsRate: number;
  ttsPitch: number;
  onChangeTtsRate: (rate: number) => void;
  onChangeTtsPitch: (pitch: number) => void;
  isSynthesizingTts: boolean;
  onSpeakTts: (text: string) => void;
  onStopTts: () => void;
  onSynthesizeTts: (segmentId: string, text: string) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

const ZOOM_OPTIONS: Array<{ id: ZoomMode; label: string }> = [
  { id: 'none', label: 'Normal' },
  { id: 'zoom_in', label: 'Zoom In' },
  { id: 'zoom_out', label: 'Zoom Out' },
  { id: 'focus_center', label: 'Fokus Tengah' },
];

const TRANSITION_OPTIONS: Array<{ id: TransitionMode; label: string }> = [
  { id: 'cut', label: 'Cut Langsung' },
  { id: 'fade', label: 'Fade Out' },
  { id: 'slide', label: 'Slide Keluar' },
];

const WORK_MODES: Array<{ id: WorkMode; label: string; desc: string }> = [
  { id: 'ai_shorts', label: 'Rekomendasi Shorts AI', desc: 'AI pilih momen & hook' },
  { id: 'manual_cut_keep', label: 'Cut & Keep Manual', desc: 'Kontrol penuh tiap potongan' },
  { id: 'hybrid', label: 'Hybrid', desc: 'Saran AI + sunting manual' },
];

export const SegmentAiPanel: React.FC<SegmentAiPanelProps> = ({
  proxyData,
  clipSources,
  clipsOrder,
  activeClipId,
  isPreparingProxy,
  onAddVideoClip,
  onSelectClip,
  onMoveClip,
  onRemoveClip,
  onAddSegmentForClip,
  workMode,
  onChangeWorkMode,
  segments,
  selectedSegmentId,
  onSelectSegment,
  onAddSegment,
  onToggleDecision,
  onUpdateSegment,
  onSplitSegment,
  onMergeNextSegment,
  onDeleteSegment,
  transcript,
  aiRecommendations,
  titleOptions,
  isAnalyzingAi,
  aiError,
  aiWarning,
  onRunAiAnalysis,
  onUseSafeTemplate,
  onApplyRecommendation,
  onApplyAllRecommendations,
  onSeekProxy,
  ttsRate,
  ttsPitch,
  onChangeTtsRate,
  onChangeTtsPitch,
  isSynthesizingTts,
  onSpeakTts,
  onStopTts,
  onSynthesizeTts,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'multi' | 'segments' | 'ai' | 'tts'>('segments');
  const selectedSegment = segments.find((s) => s.id === selectedSegmentId) || null;
  const selectedClipSource = selectedSegment
    ? clipSources.find((c) => c.id === selectedSegment.clipSourceId) || null
    : null;
  const maxDurationMs = selectedClipSource?.durationMs || proxyData?.durationMs || 15000;

  return (
    <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-4">
      {/* Work Mode Selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Mode Kerja Editor</h3>
          {proxyData && (
            <span className="text-xs text-zinc-400 font-timecode tabular-nums">
              {segments.filter((s) => s.decision === 'keep').length}/{segments.length} Segmen Keep
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {WORK_MODES.map((m) => {
            const active = workMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeWorkMode(m.id)}
                className={`min-h-[48px] px-3 py-2 rounded-xl text-left border cursor-pointer transition-colors ${
                  active
                    ? 'bg-zinc-800 border-amber-500 text-white'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                }`}
              >
                <div className="text-xs font-semibold truncate">{m.label}</div>
                <div className="text-[11px] text-zinc-400 truncate mt-0.5">{m.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Silent Video Notice */}
      {proxyData && !proxyData.hasAudio && (
        <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-start gap-2.5 text-xs text-zinc-300">
          <VolumeX className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-white">Video Tanpa Suara (Silent):</span>{' '}
            Ekstraksi audio dan transkrip ucapan AI dilewati otomatis. Gunakan alur{' '}
            <span className="text-amber-400 font-medium">Cut & Keep Manual</span> atau susun
            narasi suara dengan <span className="text-amber-400 font-medium">TTS</span>.
          </div>
        </div>
      )}

      {/* Sub-Navigation Tabs: Multi-Video | Segmen & Efek | AI & Transkrip | Narasi & TTS */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
        <button
          type="button"
          onClick={() => setActiveSubTab('multi')}
          className={`min-h-[40px] px-1 rounded-lg text-[11px] sm:text-xs font-medium cursor-pointer transition-colors ${
            activeSubTab === 'multi'
              ? 'bg-zinc-800 text-amber-400'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Multi-Video ({clipSources.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('segments')}
          className={`min-h-[40px] px-1 rounded-lg text-[11px] sm:text-xs font-medium cursor-pointer transition-colors ${
            activeSubTab === 'segments'
              ? 'bg-zinc-800 text-amber-400'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Segmen ({segments.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('ai')}
          className={`min-h-[40px] px-1 rounded-lg text-[11px] sm:text-xs font-medium cursor-pointer transition-colors ${
            activeSubTab === 'ai'
              ? 'bg-zinc-800 text-amber-400'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          AI
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('tts')}
          className={`min-h-[40px] px-1 rounded-lg text-[11px] sm:text-xs font-medium cursor-pointer transition-colors ${
            activeSubTab === 'tts'
              ? 'bg-zinc-800 text-amber-400'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          TTS
        </button>
      </div>

      {/* TAB 0: MULTI-VIDEO */}
      {activeSubTab === 'multi' && (
        <MultiVideoPanel
          clipSources={clipSources}
          clipsOrder={clipsOrder}
          activeClipId={activeClipId}
          segments={segments}
          isPreparingProxy={isPreparingProxy}
          onAddVideoClip={onAddVideoClip}
          onSelectClip={onSelectClip}
          onMoveClip={onMoveClip}
          onRemoveClip={onRemoveClip}
          onAddSegmentForClip={onAddSegmentForClip}
        />
      )}

      {/* TAB 1: MANAJEMEN SEGMEN & EFEK (KEEP / DISCARD) */}
      {activeSubTab === 'segments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-zinc-400">
              Pilih segmen Keep untuk digabung saat ekspor dari video asli
            </span>
            <button
              type="button"
              disabled={!proxyData}
              onClick={onAddSegment}
              className="min-h-[38px] px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>Tambah Segmen</span>
            </button>
          </div>

          {segments.length === 0 ? (
            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-center text-xs text-zinc-500">
              Pilih video asli terlebih dahulu untuk mulai menyusun segmen Keep/Discard.
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {segments.map((seg, index) => {
                const isSelected = seg.id === selectedSegmentId;
                const isKeep = seg.decision === 'keep';
                const sourceClip = clipSources.find((c) => c.id === seg.clipSourceId);
                const effSec =
                  (seg.endMs - seg.startMs) / 1000 / Math.max(0.25, seg.speed || 1);
                const zoomLabel =
                  ZOOM_OPTIONS.find((z) => z.id === seg.zoomMode)?.label || 'Normal';
                const transLabel =
                  TRANSITION_OPTIONS.find((t) => t.id === seg.transitionOut)?.label || 'Cut';

                return (
                  <div
                    key={seg.id}
                    onClick={() => onSelectSegment(seg.id)}
                    className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-zinc-800/90 border-amber-500/80'
                        : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {index + 1}. {seg.title}
                        </span>
                        {sourceClip && clipSources.length > 1 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 truncate max-w-[110px]">
                            {sourceClip.label}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-timecode text-zinc-400 tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          {formatTimecode(seg.startMs / 1000)} – {formatTimecode(seg.endMs / 1000)} (
                          {effSec.toFixed(1)}d)
                        </span>
                        <span className="text-amber-400">{seg.speed}x</span>
                        {seg.zoomMode !== 'none' && (
                          <span className="text-sky-300">{zoomLabel}</span>
                        )}
                        {seg.transitionOut !== 'cut' && (
                          <span className="text-violet-300">{transLabel}</span>
                        )}
                        {seg.ttsAudioPath && <span className="text-emerald-400">TTS Siap</span>}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleDecision(seg.id);
                      }}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                        isKeep
                          ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/60'
                          : 'bg-zinc-900 text-zinc-400 border border-zinc-700'
                      }`}
                    >
                      {isKeep ? 'Keep' : 'Discard'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Selected Segment Editor */}
          {selectedSegment && (
            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-400">
                  Sunting Segmen Terpilih
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSplitSegment(selectedSegment.id)}
                    title="Pecah segmen menjadi dua"
                    className="min-h-[34px] px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Scissors className="w-3 h-3 text-amber-400" />
                    <span>Pecah</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onMergeNextSegment(selectedSegment.id)}
                    disabled={
                      segments.findIndex((s) => s.id === selectedSegment.id) >=
                      segments.length - 1
                    }
                    title="Gabung dengan segmen berikutnya"
                    className="min-h-[34px] px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                  >
                    <GitMerge className="w-3 h-3 text-amber-400" />
                    <span>Gabung</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSegment(selectedSegment.id)}
                    disabled={segments.length <= 1}
                    aria-label="Hapus segmen"
                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-zinc-800 hover:bg-rose-950 disabled:opacity-40 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Judul Segmen</label>
                <input
                  type="text"
                  value={selectedSegment.title}
                  onChange={(e) =>
                    onUpdateSegment(selectedSegment.id, { title: e.target.value })
                  }
                  className="w-full min-h-[38px] px-3 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:border-amber-500 outline-none"
                />
              </div>

              {(selectedSegment.titleSuggestions.length > 0 || titleOptions.length > 0) && (
                <div className="space-y-1">
                  <span className="block text-[11px] text-zinc-400">
                    Referensi Judul (ketuk untuk pakai):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(
                      new Set([...selectedSegment.titleSuggestions, ...titleOptions])
                    )
                      .slice(0, 5)
                      .map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => onUpdateSegment(selectedSegment.id, { title: opt })}
                          className="min-h-[30px] px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 truncate max-w-[200px] cursor-pointer"
                        >
                          {opt}
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-zinc-400">Mulai</span>
                    <span className="font-timecode text-zinc-200 tabular-nums">
                      {formatTimecode(selectedSegment.startMs / 1000)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, selectedSegment.endMs - 300)}
                    step={100}
                    value={selectedSegment.startMs}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateSegment(selectedSegment.id, { startMs: val });
                      onSeekProxy(val);
                    }}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-zinc-400">Akhir</span>
                    <span className="font-timecode text-zinc-200 tabular-nums">
                      {formatTimecode(selectedSegment.endMs / 1000)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={Math.min(maxDurationMs, selectedSegment.startMs + 300)}
                    max={maxDurationMs}
                    step={100}
                    value={selectedSegment.endMs}
                    onChange={(e) =>
                      onUpdateSegment(selectedSegment.id, { endMs: Number(e.target.value) })
                    }
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Teks Subtitle / Layar (Preview di atas Proxy)
                </label>
                <input
                  type="text"
                  value={selectedSegment.subtitleText}
                  onChange={(e) =>
                    onUpdateSegment(selectedSegment.id, { subtitleText: e.target.value })
                  }
                  placeholder="Tulis teks overlay untuk segmen ini..."
                  className="w-full min-h-[38px] px-3 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:border-amber-500 outline-none"
                />
              </div>

              {/* Efek Segmen: Speed, Zoom, Transisi Keluar */}
              <div className="pt-2 border-t border-zinc-800/80 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">Kecepatan Segmen (Speed)</span>
                    <span className="font-timecode text-amber-400 font-semibold tabular-nums">
                      {selectedSegment.speed}x
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {SPEED_OPTIONS.map((spd) => {
                      const active = Math.abs(selectedSegment.speed - spd) < 0.01;
                      return (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => onUpdateSegment(selectedSegment.id, { speed: spd })}
                          className={`min-h-[34px] rounded-lg text-[11px] font-timecode font-semibold border cursor-pointer transition-colors ${
                            active
                              ? 'bg-zinc-800 border-amber-500 text-amber-400'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {spd}x
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] text-zinc-400">Efek Zoom Kamera</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {ZOOM_OPTIONS.map((z) => {
                      const active = selectedSegment.zoomMode === z.id;
                      return (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => onUpdateSegment(selectedSegment.id, { zoomMode: z.id })}
                          className={`min-h-[36px] px-2 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                            active
                              ? 'bg-zinc-800 border-amber-500 text-amber-400'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {z.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] text-zinc-400">
                    Transisi Keluar ke Segmen Berikutnya
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {TRANSITION_OPTIONS.map((tr) => {
                      const active = selectedSegment.transitionOut === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() =>
                            onUpdateSegment(selectedSegment.id, { transitionOut: tr.id })
                          }
                          className={`min-h-[36px] px-2 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                            active
                              ? 'bg-zinc-800 border-amber-500 text-amber-400'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {tr.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Preset Warna Teks */}
              <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                <span className="block text-[11px] text-zinc-400">Preset Warna & Gaya Teks</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {TEXT_STYLE_PRESETS.map((preset) => {
                    const active = selectedSegment.textStylePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateSegment(selectedSegment.id, {
                            textStylePreset: preset.id as TextStylePresetId,
                          })
                        }
                        title={preset.description}
                        className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                          active
                            ? 'bg-zinc-800 border-amber-500 text-amber-400'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTEGRASI AI (TRANSKRIP & REKOMENDASI KLIP) */}
      {activeSubTab === 'ai' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-white">
                Analisis Audio & Rekomendasi Shorts AI
              </div>
              <div className="text-[11px] text-zinc-400">
                {proxyData?.hasAudio
                  ? 'Memproses audio ekstraksi menjadi transkrip, hook judul & narasi.'
                  : 'Mode ideasi narasi & struktur segmen untuk video bisu.'}
              </div>
            </div>

            <button
              type="button"
              disabled={!proxyData || isAnalyzingAi}
              onClick={onRunAiAnalysis}
              className="min-h-[40px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {isAnalyzingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isAnalyzingAi
                  ? 'Menganalisis...'
                  : proxyData?.hasAudio
                  ? 'Analisis Audio AI'
                  : 'Buat Ide Segmen AI'}
              </span>
            </button>
          </div>

          {aiWarning && (
            <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] text-amber-300">
              {aiWarning}
            </div>
          )}

          {aiError && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-800/60 space-y-2 text-xs text-rose-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="min-w-0 break-words">{aiError}</div>
              </div>
              <button
                type="button"
                disabled={!proxyData}
                onClick={onUseSafeTemplate}
                className="min-h-[36px] px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-medium cursor-pointer"
              >
                Gunakan Template Segmen Aman (Offline Fallback)
              </button>
            </div>
          )}

          {/* Timestamped Transcript */}
          {transcript.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-zinc-200">
                Transkrip Bertimestamp (ketuk untuk lompat)
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {transcript.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSeekProxy(item.startMs)}
                    className="w-full text-left p-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800 flex items-start gap-2.5 cursor-pointer"
                  >
                    <span className="font-timecode text-[11px] text-amber-400 tabular-nums shrink-0 mt-0.5">
                      {formatTimecode(item.startMs / 1000)}
                    </span>
                    <span className="text-xs text-zinc-200 leading-relaxed">{item.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* AI Recommendations */}
          {aiRecommendations.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200">
                  Rekomendasi Klip AI ({aiRecommendations.length})
                </span>
                <button
                  type="button"
                  onClick={onApplyAllRecommendations}
                  className="min-h-[34px] px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-400 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Wand2 className="w-3 h-3" />
                  <span>Terapkan Semua ke Segmen</span>
                </button>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {aiRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white">{rec.titleHook}</div>
                        <div className="text-[11px] font-timecode text-zinc-400 tabular-nums mt-0.5">
                          {formatTimecode(rec.startMs / 1000)} – {formatTimecode(rec.endMs / 1000)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApplyRecommendation(rec)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>Terapkan</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">{rec.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: NARASI & TEXT-TO-SPEECH (TTS KOTLIN) */}
      {activeSubTab === 'tts' && (
        <div className="space-y-4">
          {selectedSegment ? (
            <>
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">
                  Segmen aktif:{' '}
                  <strong className="text-zinc-100">{selectedSegment.title}</strong>
                </span>
                <span className="font-timecode text-amber-400 tabular-nums">
                  {formatTimecode(selectedSegment.startMs / 1000)}–
                  {formatTimecode(selectedSegment.endMs / 1000)}
                </span>
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1.5">
                  Draf Narasi Suara (TTS)
                </label>
                <textarea
                  rows={3}
                  value={selectedSegment.narrationDraft}
                  onChange={(e) =>
                    onUpdateSegment(selectedSegment.id, { narrationDraft: e.target.value })
                  }
                  placeholder="Tulis teks narasi untuk dibacakan oleh Android TextToSpeech..."
                  className="w-full p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:border-amber-500 outline-none resize-none leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-400">Kecepatan Suara</span>
                    <span className="font-timecode text-zinc-200 tabular-nums">
                      {ttsRate.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.1}
                    value={ttsRate}
                    onChange={(e) => onChangeTtsRate(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-400">Nada (Pitch)</span>
                    <span className="font-timecode text-zinc-200 tabular-nums">
                      {ttsPitch.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.7}
                    max={1.5}
                    step={0.1}
                    value={ttsPitch}
                    onChange={(e) => onChangeTtsPitch(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!selectedSegment.narrationDraft.trim()}
                  onClick={() => onSpeakTts(selectedSegment.narrationDraft)}
                  className="min-h-[42px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4 text-amber-400" />
                  <span>Uji Suara TTS</span>
                </button>

                <button
                  type="button"
                  onClick={onStopTts}
                  className="min-h-[42px] px-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 text-rose-400" />
                  <span>Hentikan</span>
                </button>

                <button
                  type="button"
                  disabled={!selectedSegment.narrationDraft.trim() || isSynthesizingTts}
                  onClick={() =>
                    onSynthesizeTts(selectedSegment.id, selectedSegment.narrationDraft)
                  }
                  className="min-h-[42px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isSynthesizingTts ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  <span>Buat Audio Narasi</span>
                </button>
              </div>

              {selectedSegment.ttsAudioPath && (
                <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2 text-xs">
                  <div className="text-emerald-400 font-medium">
                    File audio narasi tersimpan di cache
                  </div>
                  <div className="text-[11px] font-timecode text-zinc-400 break-all">
                    {selectedSegment.ttsAudioPath}
                  </div>
                  {selectedSegment.ttsPlayableUrl && (
                    <audio
                      src={selectedSegment.ttsPlayableUrl}
                      controls
                      className="w-full h-9"
                    />
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-zinc-500">
              Pilih video & segmen terlebih dahulu untuk menyusun draf narasi dan TTS.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
