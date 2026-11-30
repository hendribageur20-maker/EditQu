import React from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRightFromLine,
  ArrowUp,
  ArrowUpFromLine,
  Check,
  Focus,
  FolderPlus,
  Frame,
  GitMerge,
  HardDrive,
  Layers,
  Loader2,
  Maximize2,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  RefreshCw,
  Scissors,
  Sparkles,
  Square,
  SunMedium,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TEXT_STYLE_PRESETS } from '../../services/aiService';
import { formatBytes, formatTimecode, isNativeAndroid } from '../../services/videoEngine';
import {
  AiClipRecommendation,
  AspectRatioId,
  ClipSource,
  FinalExportConfig,
  StorageCheckResult,
  TextStylePresetId,
  TranscriptItem,
  TransitionMode,
  VideoSegment,
  WorkMode,
  ZoomMode,
} from '../../types';

export type StudioToolId =
  | 'storage'
  | 'clips'
  | 'trim'
  | 'speed'
  | 'zoom'
  | 'transition'
  | 'text'
  | 'ai'
  | 'tts'
  | 'export_cfg';

interface StudioToolSheetsProps {
  activeTool: StudioToolId;
  storageInfo: StorageCheckResult | null;
  isCheckingStorage: boolean;
  onRefreshStorage: () => void;
  onCleanupProxies: () => void;

  clipSources: ClipSource[];
  clipsOrder: string[];
  activeClipId: string | null;
  isPreparingProxy: boolean;
  manualUri: string;
  onChangeManualUri: (uri: string) => void;
  onProcessManualUri: () => void;
  onAddVideoClip: () => void;
  onSelectClip: (clipId: string) => void;
  onMoveClip: (clipId: string, dir: 'up' | 'down') => void;
  onRemoveClip: (clipId: string) => void;
  onAddSegmentForClip: (clipId: string) => void;

  segments: VideoSegment[];
  selectedSegment: VideoSegment | null;
  maxDurationMs: number;
  onToggleDecision: (id: string) => void;
  onUpdateSegment: (id: string, patch: Partial<VideoSegment>) => void;
  onSplitSegment: (id: string) => void;
  onMergeNextSegment: (id: string) => void;
  onDeleteSegment: (id: string) => void;
  onSeekProxy: (ms: number) => void;

  workMode: WorkMode;
  onChangeWorkMode: (mode: WorkMode) => void;
  hasActiveAudio: boolean;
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

  ttsRate: number;
  ttsPitch: number;
  onChangeTtsRate: (r: number) => void;
  onChangeTtsPitch: (p: number) => void;
  isSynthesizingTts: boolean;
  onSpeakTts: (text: string) => void;
  onStopTts: () => void;
  onSynthesizeTts: (segmentId: string, text: string) => void;

  finalExportConfig: FinalExportConfig;
  onChangeExportConfig: (patch: Partial<FinalExportConfig>) => void;
  keepCount: number;
  totalKeepDurationSec: number;
  isExporting: boolean;
  onExportFinal: () => void;
}

const SPEED_VALUES = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

const ZOOM_MODES: Array<{
  id: ZoomMode;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'none', label: 'Normal', shortLabel: 'Normal', icon: Maximize2 },
  { id: 'zoom_in', label: 'Zoom In', shortLabel: 'Zoom In', icon: ZoomIn },
  { id: 'zoom_out', label: 'Zoom Out', shortLabel: 'Zoom Out', icon: ZoomOut },
  { id: 'focus_center', label: 'Fokus Tengah', shortLabel: 'Fokus', icon: Focus },
];

const TRANSITION_MODES: Array<{
  id: TransitionMode;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'cut', label: 'Cut', shortLabel: 'Cut', icon: Scissors },
  { id: 'fade', label: 'Fade', shortLabel: 'Fade', icon: SunMedium },
  { id: 'slide', label: 'Slide', shortLabel: 'Slide', icon: ArrowRightFromLine },
];

const RATIO_OPTIONS: Array<{
  id: AspectRatioId;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: '9:16', icon: RectangleVertical },
  { id: '16:9', icon: RectangleHorizontal },
  { id: '1:1', icon: Square },
  { id: '4:5', icon: Frame },
];

export const StudioToolSheets: React.FC<StudioToolSheetsProps> = (props) => {
  const { activeTool, selectedSegment } = props;

  if (activeTool === 'storage') {
    const info = props.storageInfo;
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive
              className={`w-5 h-5 shrink-0 ${
                info?.sufficientForEditing ? 'text-emerald-400' : 'text-rose-400'
              }`}
            />
            <div className="min-w-0">
              <div className="text-[10px] text-zinc-400 leading-tight">Sisa Ruang HP</div>
              <div className="font-timecode text-sm font-semibold text-white tabular-nums">
                {info ? `${info.availableMb.toLocaleString('id-ID')} MB` : '...'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={props.onRefreshStorage}
              disabled={props.isCheckingStorage}
              aria-label="Cek ulang ruang simpan"
              title="Cek ulang ruang simpan"
              className="min-w-[44px] min-h-[42px] px-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center gap-1.5 text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${props.isCheckingStorage ? 'animate-spin' : ''}`}
              />
              <span className="text-[11px] font-medium">Cek</span>
            </button>
            <button
              type="button"
              onClick={props.onCleanupProxies}
              aria-label="Bersihkan cache proxy"
              title="Bersihkan cache proxy & TTS"
              className="min-w-[44px] min-h-[42px] px-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800/60 flex items-center justify-center gap-1.5 text-rose-300 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Bersih</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeTool === 'clips') {
    const orderedClips = props.clipsOrder
      .map((id) => props.clipSources.find((c) => c.id === id))
      .filter((c): c is ClipSource => Boolean(c));

    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-timecode text-xs text-zinc-300 tabular-nums">
            {orderedClips.length} Klip
          </span>
          <button
            type="button"
            onClick={props.onAddVideoClip}
            disabled={props.isPreparingProxy}
            aria-label="Tambah video"
            title="Tambah video dari galeri"
            className="min-w-[44px] min-h-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            {props.isPreparingProxy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FolderPlus className="w-4 h-4" />
            )}
            <span className="text-xs font-semibold">Tambah</span>
          </button>
        </div>

        {isNativeAndroid() && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={props.manualUri}
              onChange={(e) => props.onChangeManualUri(e.target.value)}
              placeholder="content://..."
              className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:border-amber-500 outline-none"
            />
            <button
              type="button"
              disabled={!props.manualUri.trim() || props.isPreparingProxy}
              onClick={props.onProcessManualUri}
              aria-label="Muat URI"
              title="Proses URI"
              className="min-w-[40px] min-h-[38px] rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 flex items-center justify-center text-amber-400 cursor-pointer"
            >
              <Check className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          {orderedClips.map((clip, idx) => {
            const active = clip.id === props.activeClipId;
            return (
              <div
                key={clip.id}
                onClick={() => props.onSelectClip(clip.id)}
                className={`p-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                  active
                    ? 'bg-zinc-800 border-amber-500/80'
                    : 'bg-zinc-950 border-zinc-800'
                }`}
              >
                <div className="min-w-0 flex-1 flex items-center gap-2">
                  <span className="w-5 h-5 rounded bg-zinc-900 text-[11px] font-timecode text-amber-400 flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  {clip.hasAudio ? (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs text-white truncate">{clip.label}</div>
                    <div className="text-[10px] font-timecode text-zinc-400 tabular-nums">
                      {formatTimecode(clip.durationMs / 1000)} · {formatBytes(clip.proxySizeBytes)}
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => props.onAddSegmentForClip(clip.id)}
                    aria-label="Tambah segmen klip"
                    title="Tambah segmen untuk klip ini"
                    className="h-8 px-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center gap-1 text-amber-400 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span className="text-[10px] font-medium">Seg</span>
                  </button>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => props.onMoveClip(clip.id, 'up')}
                    aria-label="Geser klip naik"
                    title="Naikkan urutan"
                    className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === orderedClips.length - 1}
                    onClick={() => props.onMoveClip(clip.id, 'down')}
                    aria-label="Geser klip turun"
                    title="Turunkan urutan"
                    className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onRemoveClip(clip.id)}
                    aria-label="Hapus klip"
                    title="Hapus klip"
                    className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (activeTool === 'trim') {
    if (!selectedSegment) {
      return (
        <div className="p-4 flex justify-center">
          <FolderPlus className="w-6 h-6 text-zinc-600" />
        </div>
      );
    }
    const segIdx = props.segments.findIndex((s) => s.id === selectedSegment.id);
    const isKeep = selectedSegment.decision === 'keep';

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => props.onToggleDecision(selectedSegment.id)}
              aria-label={isKeep ? 'Ubah ke Discard' : 'Ubah ke Keep'}
              title={isKeep ? 'Keep (ikut ekspor)' : 'Discard (dibuang)'}
              className={`min-h-[40px] px-2.5 rounded-xl border flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                isKeep
                  ? 'bg-emerald-950/70 border-emerald-600 text-emerald-300'
                  : 'bg-zinc-950 border-zinc-700 text-zinc-400'
              }`}
            >
              {isKeep ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
              <span className="text-[11px] font-semibold">{isKeep ? 'Keep' : 'Buang'}</span>
            </button>

            <button
              type="button"
              onClick={() => props.onSplitSegment(selectedSegment.id)}
              aria-label="Pecah segmen"
              title="Pecah segmen"
              className="min-h-[40px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center gap-1 text-amber-400 cursor-pointer whitespace-nowrap"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Pecah</span>
            </button>

            <button
              type="button"
              disabled={segIdx < 0 || segIdx >= props.segments.length - 1}
              onClick={() => props.onMergeNextSegment(selectedSegment.id)}
              aria-label="Gabung segmen berikutnya"
              title="Gabung dengan segmen berikutnya"
              className="min-h-[40px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 disabled:opacity-30 flex items-center justify-center gap-1 text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Gabung</span>
            </button>
          </div>

          <button
            type="button"
            disabled={props.segments.length <= 1}
            onClick={() => props.onDeleteSegment(selectedSegment.id)}
            aria-label="Hapus segmen"
            title="Hapus segmen"
            className="min-h-[40px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 disabled:opacity-30 flex items-center justify-center gap-1 text-rose-400 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="text-[11px] font-medium">Hapus</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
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
                const v = Number(e.target.value);
                props.onUpdateSegment(selectedSegment.id, { startMs: v });
                props.onSeekProxy(v);
              }}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400">Akhir</span>
              <span className="font-timecode text-zinc-200 tabular-nums">
                {formatTimecode(selectedSegment.endMs / 1000)}
              </span>
            </div>
            <input
              type="range"
              min={Math.min(props.maxDurationMs, selectedSegment.startMs + 300)}
              max={props.maxDurationMs}
              step={100}
              value={selectedSegment.endMs}
              onChange={(e) =>
                props.onUpdateSegment(selectedSegment.id, { endMs: Number(e.target.value) })
              }
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
        </div>
      </div>
    );
  }

  if (activeTool === 'speed') {
    if (!selectedSegment) return null;
    return (
      <div className="grid grid-cols-6 gap-1.5 py-1">
        {SPEED_VALUES.map((spd) => {
          const active = Math.abs(selectedSegment.speed - spd) < 0.01;
          return (
            <button
              key={spd}
              type="button"
              onClick={() => props.onUpdateSegment(selectedSegment.id, { speed: spd })}
              aria-label={`Kecepatan ${spd}x`}
              className={`min-h-[44px] rounded-xl font-timecode text-xs font-semibold border cursor-pointer ${
                active
                  ? 'bg-amber-500 border-amber-400 text-zinc-950'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300'
              }`}
            >
              {spd}x
            </button>
          );
        })}
      </div>
    );
  }

  if (activeTool === 'zoom') {
    if (!selectedSegment) return null;
    return (
      <div className="grid grid-cols-4 gap-1.5 py-1">
        {ZOOM_MODES.map((z) => {
          const Icon = z.icon;
          const active = selectedSegment.zoomMode === z.id;
          return (
            <button
              key={z.id}
              type="button"
              onClick={() => props.onUpdateSegment(selectedSegment.id, { zoomMode: z.id })}
              aria-label={z.label}
              title={z.label}
              className={`min-h-[50px] px-1.5 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-amber-500 border-amber-400 text-zinc-950'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-[10px] font-semibold leading-none">{z.shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (activeTool === 'transition') {
    if (!selectedSegment) return null;
    return (
      <div className="grid grid-cols-3 gap-2 py-1">
        {TRANSITION_MODES.map((tr) => {
          const Icon = tr.icon;
          const active = selectedSegment.transitionOut === tr.id;
          return (
            <button
              key={tr.id}
              type="button"
              onClick={() => props.onUpdateSegment(selectedSegment.id, { transitionOut: tr.id })}
              aria-label={tr.label}
              title={tr.label}
              className={`min-h-[50px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-amber-500 border-amber-400 text-zinc-950'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-[10px] font-semibold leading-none">{tr.shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (activeTool === 'text') {
    if (!selectedSegment) return null;
    const presetShortNames: Record<TextStylePresetId, string> = {
      high_contrast_box: 'Kotak',
      keyword_highlight: 'Sorot',
      clean_minimal: 'Polos',
    };
    return (
      <div className="space-y-2.5">
        <input
          type="text"
          value={selectedSegment.subtitleText}
          onChange={(e) =>
            props.onUpdateSegment(selectedSegment.id, { subtitleText: e.target.value })
          }
          placeholder="Tulis teks atau subtitle segmen..."
          className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:border-amber-500 outline-none"
        />
        <div className="grid grid-cols-3 gap-2">
          {TEXT_STYLE_PRESETS.map((preset) => {
            const active = selectedSegment.textStylePreset === preset.id;
            const swatchClass =
              preset.id === 'high_contrast_box'
                ? 'bg-zinc-950 text-amber-300 border-amber-400/70'
                : preset.id === 'keyword_highlight'
                ? 'bg-amber-400 text-zinc-950 border-amber-300'
                : 'bg-zinc-900 text-white border-zinc-700';
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  props.onUpdateSegment(selectedSegment.id, {
                    textStylePreset: preset.id as TextStylePresetId,
                  })
                }
                aria-label={preset.label}
                title={preset.label}
                className={`min-h-[46px] px-2 rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  active ? 'ring-2 ring-amber-400' : ''
                } ${swatchClass}`}
              >
                <Type className="w-3.5 h-3.5 shrink-0" />
                <span className="text-[11px] font-semibold">
                  {presetShortNames[preset.id as TextStylePresetId]}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (activeTool === 'ai') {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {/* Work mode with short names */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
            {(
              [
                { id: 'ai_shorts', label: 'Shorts', icon: Sparkles, title: 'Rekomendasi Shorts AI' },
                { id: 'manual_cut_keep', label: 'Manual', icon: Scissors, title: 'Cut & Keep Manual' },
                { id: 'hybrid', label: 'Hybrid', icon: Layers, title: 'Hybrid' },
              ] as const
            ).map((wm) => {
              const Icon = wm.icon;
              const active = props.workMode === wm.id;
              return (
                <button
                  key={wm.id}
                  type="button"
                  onClick={() => props.onChangeWorkMode(wm.id)}
                  aria-label={wm.title}
                  title={wm.title}
                  className={`h-9 px-2 rounded-lg flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                    active ? 'bg-zinc-800 text-amber-400' : 'text-zinc-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="text-[10px] font-semibold">{wm.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {!props.hasActiveAudio && (
              <span
                title="Video tanpa suara (Silent)"
                className="h-9 px-2 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center gap-1 text-zinc-400 whitespace-nowrap"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span className="text-[10px]">Bisu</span>
              </span>
            )}
            <button
              type="button"
              disabled={props.isAnalyzingAi}
              onClick={props.onRunAiAnalysis}
              aria-label="Analisis AI"
              title="Jalankan Analisis AI"
              className="min-w-[44px] h-9 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {props.isAnalyzingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span className="text-[11px] font-semibold">
                {props.isAnalyzingAi ? 'Proses' : 'Analisis'}
              </span>
            </button>
            {props.aiRecommendations.length > 0 && (
              <button
                type="button"
                onClick={props.onApplyAllRecommendations}
                aria-label="Terapkan semua rekomendasi AI"
                title="Terapkan semua rekomendasi AI ke segmen"
                className="h-9 px-2.5 rounded-xl bg-zinc-800 border border-zinc-700 text-amber-400 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span className="text-[10px] font-semibold">Semua</span>
              </button>
            )}
          </div>
        </div>

        {props.aiError && (
          <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-800/70 flex items-center justify-between gap-2 text-xs text-rose-200">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="truncate">{props.aiError}</span>
            </div>
            <button
              type="button"
              onClick={props.onUseSafeTemplate}
              aria-label="Gunakan template aman"
              title="Template segmen offline"
              className="h-9 px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center justify-center gap-1 text-amber-400 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="text-[10px] font-semibold">Template</span>
            </button>
          </div>
        )}

        {props.aiRecommendations.length > 0 && (
          <div className="space-y-1.5">
            {props.aiRecommendations.map((rec) => (
              <div
                key={rec.id}
                className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">{rec.titleHook}</div>
                  <div className="text-[10px] font-timecode text-zinc-400 tabular-nums">
                    {formatTimecode(rec.startMs / 1000)}–{formatTimecode(rec.endMs / 1000)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => props.onApplyRecommendation(rec)}
                  aria-label="Terapkan klip"
                  title="Terapkan ke segmen"
                  className="h-9 px-2.5 rounded-lg bg-amber-500 text-zinc-950 flex items-center justify-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span className="text-[10px] font-semibold">Pakai</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {props.transcript.length > 0 && (
          <div className="space-y-1">
            {props.transcript.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => props.onSeekProxy(item.startMs)}
                className="w-full text-left p-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 flex items-start gap-2 cursor-pointer"
              >
                <span className="font-timecode text-[10px] text-amber-400 shrink-0 mt-0.5 tabular-nums">
                  {formatTimecode(item.startMs / 1000)}
                </span>
                <span className="text-xs text-zinc-200 leading-snug">{item.text}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeTool === 'tts') {
    if (!selectedSegment) return null;
    return (
      <div className="space-y-2.5">
        <textarea
          rows={2}
          value={selectedSegment.narrationDraft}
          onChange={(e) =>
            props.onUpdateSegment(selectedSegment.id, { narrationDraft: e.target.value })
          }
          placeholder="Tulis teks narasi TTS untuk segmen ini..."
          className="w-full p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:border-amber-500 outline-none resize-none"
        />

        <div className="grid grid-cols-2 gap-3 items-center">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-zinc-400 shrink-0">Laju</span>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={props.ttsRate}
              onChange={(e) => props.onChangeTtsRate(Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
            <span className="font-timecode text-[10px] text-zinc-300 tabular-nums shrink-0">
              {props.ttsRate.toFixed(1)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-zinc-400 shrink-0">Nada</span>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.1}
              value={props.ttsPitch}
              onChange={(e) => props.onChangeTtsPitch(Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
            <span className="font-timecode text-[10px] text-zinc-300 tabular-nums shrink-0">
              {props.ttsPitch.toFixed(1)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!selectedSegment.narrationDraft.trim()}
            onClick={() => props.onSpeakTts(selectedSegment.narrationDraft)}
            aria-label="Uji suara TTS"
            title="Putar suara TTS"
            className="min-h-[42px] px-2 rounded-xl bg-zinc-800 disabled:opacity-40 text-amber-400 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            <span className="text-[11px] font-semibold">Uji</span>
          </button>
          <button
            type="button"
            onClick={props.onStopTts}
            aria-label="Hentikan TTS"
            title="Hentikan suara"
            className="min-h-[42px] px-2 rounded-xl bg-zinc-950 border border-zinc-800 text-rose-400 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[11px] font-semibold">Stop</span>
          </button>
          <button
            type="button"
            disabled={!selectedSegment.narrationDraft.trim() || props.isSynthesizingTts}
            onClick={() =>
              props.onSynthesizeTts(selectedSegment.id, selectedSegment.narrationDraft)
            }
            aria-label="Buat file audio TTS"
            title="Simpan audio TTS untuk ekspor"
            className="min-h-[42px] px-2 rounded-xl bg-amber-500 disabled:opacity-40 text-zinc-950 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {props.isSynthesizingTts ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Wand2 className="w-4 h-4 shrink-0" />
            )}
            <span className="text-[11px] font-semibold">
              {selectedSegment.ttsAudioPath ? 'Perbarui' : 'Simpan'}
            </span>
          </button>
        </div>

        {selectedSegment.ttsPlayableUrl && (
          <audio src={selectedSegment.ttsPlayableUrl} controls className="w-full h-8" />
        )}
      </div>
    );
  }

  // export_cfg
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-1.5">
        {RATIO_OPTIONS.map((r) => {
          const Icon = r.icon;
          const active = props.finalExportConfig.aspectRatio === r.id;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => props.onChangeExportConfig({ aspectRatio: r.id })}
              aria-label={`Rasio ${r.id}`}
              title={r.id}
              className={`min-h-[44px] rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-zinc-800 border-amber-500 text-amber-400'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="font-timecode text-[10px]">{r.id}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {(['720p', '1080p'] as const).map((resOpt) => (
          <button
            key={resOpt}
            type="button"
            onClick={() => props.onChangeExportConfig({ resolution: resOpt })}
            className={`min-h-[42px] rounded-xl border font-timecode text-xs font-semibold cursor-pointer whitespace-nowrap ${
              props.finalExportConfig.resolution === resOpt
                ? 'bg-zinc-800 border-amber-500 text-amber-400'
                : 'bg-zinc-950 border-zinc-800 text-zinc-400'
            }`}
          >
            {resOpt}
          </button>
        ))}

        <button
          type="button"
          onClick={() =>
            props.onChangeExportConfig({
              mergeKeepSegments: !props.finalExportConfig.mergeKeepSegments,
            })
          }
          aria-label="Gabung semua segmen Keep"
          title="Gabung semua segmen Keep menjadi 1 file"
          className={`min-h-[42px] px-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
            props.finalExportConfig.mergeKeepSegments
              ? 'bg-zinc-800 border-amber-500 text-amber-400'
              : 'bg-zinc-950 border-zinc-800 text-zinc-500'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="text-[9.5px] font-medium leading-none">Gabung</span>
        </button>

        <button
          type="button"
          onClick={() =>
            props.onChangeExportConfig({
              fastCopy: !props.finalExportConfig.fastCopy,
            })
          }
          aria-label="Fast Copy"
          title="Potong cepat tanpa re-encode (jika 1 segmen tanpa efek)"
          className={`min-h-[42px] px-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
            props.finalExportConfig.fastCopy
              ? 'bg-zinc-800 border-amber-500 text-amber-400'
              : 'bg-zinc-950 border-zinc-800 text-zinc-500'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span className="text-[9.5px] font-medium leading-none">Cepat</span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="font-timecode text-xs text-zinc-400 tabular-nums">
          {props.keepCount} segmen · {props.totalKeepDurationSec.toFixed(1)}s
        </span>
        <button
          type="button"
          disabled={props.keepCount === 0 || props.isExporting}
          onClick={props.onExportFinal}
          aria-label="Export video akhir"
          title="Ekspor gabungan dari video asli"
          className="min-w-[64px] min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          {props.isExporting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ArrowUpFromLine className="w-4 h-4" />
          )}
          <span className="text-xs font-semibold">Ekspor</span>
        </button>
      </div>
    </div>
  );
};
