export type VideoFilterId = 'normal' | 'vivid' | 'warm' | 'noir' | 'cinema' | 'fade';

export type AspectRatioId = '16:9' | '9:16' | '1:1' | '4:5';

export type EditorTab = 'proxy' | 'timeline' | 'media' | 'teks' | 'filter';

export type WorkMode = 'ai_shorts' | 'manual_cut_keep' | 'hybrid';

export type SegmentDecision = 'keep' | 'discard';

export type TextStylePresetId = 'high_contrast_box' | 'keyword_highlight' | 'clean_minimal';

export type ZoomMode = 'none' | 'zoom_in' | 'zoom_out' | 'focus_center';

export type TransitionMode = 'cut' | 'fade' | 'slide';

export interface ClipSource {
  id: string;
  uriOrPath: string;
  proxyPath: string;
  proxyPlayableUrl: string;
  audioPath: string | null;
  audioPlayableUrl: string | null;
  hasAudio: boolean;
  durationMs: number;
  width: number;
  height: number;
  proxySizeBytes: number;
  label: string;
  proxyStatus: 'ready' | 'processing' | 'error';
}

export interface FinalExportConfig {
  aspectRatio: AspectRatioId;
  resolution: '720p' | '1080p';
  mergeKeepSegments: boolean;
  fastCopy: boolean;
}

export interface VideoSegment {
  id: string;
  clipSourceId: string;
  title: string;
  startMs: number;
  endMs: number;
  decision: SegmentDecision;
  speed: number;
  zoomMode: ZoomMode;
  transitionOut: TransitionMode;
  subtitleText: string;
  narrationDraft: string;
  titleSuggestions: string[];
  textStylePreset: TextStylePresetId;
  ttsAudioPath?: string | null;
  ttsPlayableUrl?: string | null;
}

export interface TranscriptItem {
  startMs: number;
  endMs: number;
  text: string;
}

export interface AiClipRecommendation {
  id: string;
  titleHook: string;
  summary: string;
  startMs: number;
  endMs: number;
  narrationDraft: string;
  subtitleText: string;
  titleSuggestions: string[];
}

export interface AiAnalysisResult {
  transcript: TranscriptItem[];
  recommendedClips: AiClipRecommendation[];
  titleOptions: string[];
  textStylePreset: TextStylePresetId;
  warning?: string;
}

export interface TtsSynthResult {
  audioFilePath: string | null;
  playableUrl: string | null;
  fileName: string;
  sizeBytes: number;
  isBrowserSimulated?: boolean;
}

export interface MediaAsset {
  id: string;
  name: string;
  sourceType: 'sample' | 'file';
  srcUrl: string;
  nativeUri?: string;
  thumbnailUrl: string;
  durationSec: number;
  width: number;
  height: number;
}

export interface TimelineClip {
  id: string;
  mediaId: string;
  name: string;
  sourceType: 'sample' | 'file';
  srcUrl: string;
  nativeUri?: string;
  thumbnailUrl: string;
  totalDurationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  speed: number;
  volume: number;
  muted: boolean;
  filter: VideoFilterId;
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface TextOverlay {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  xPercent: number;
  yPercent: number;
  fontSize: number;
  color: string;
  hasBackdrop: boolean;
}

export interface ExportSettings {
  resolution: '720p' | '1080p';
  fps: 30 | 60;
  aspectRatio: AspectRatioId;
}

export interface ExportResultInfo {
  blobUrl?: string;
  outputPath?: string;
  fileName: string;
  sizeBytes: number;
  engineUsed: string;
}

export interface EngineStatus {
  isNativeAndroid: boolean;
  engineLabel: string;
  hardwareAccelerated: boolean;
}

export interface StorageCheckResult {
  availableBytes: number;
  availableMb: number;
  totalBytes: number;
  sufficientForEditing: boolean;
  cachePath: string;
  exportPath: string;
}

export interface ProxyPrepareResult {
  originalUri: string;
  displayName: string;
  proxyFilePath: string;
  proxyPlayableUrl: string;
  audioFilePath: string | null;
  audioPlayableUrl: string | null;
  hasAudio: boolean;
  durationMs: number;
  width: number;
  height: number;
  proxyWidth: number;
  proxyHeight: number;
  proxySizeBytes: number;
}

export interface OriginalSegmentExportResult {
  outputUri: string;
  outputPath: string;
  playableUrl?: string;
  fileName: string;
  sizeBytes: number;
  durationMs: number;
  modeUsed: string;
}

export interface CleanupProxiesResult {
  deletedCount: number;
  freedBytes: number;
}
