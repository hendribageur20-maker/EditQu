import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, Loader2, X } from 'lucide-react';
import {
  AspectRatioId,
  EngineStatus,
  ExportResultInfo,
  ExportSettings,
  TextOverlay,
  TimelineClip,
} from '../../types';
import { exportTimelineVideo } from '../../services/videoEngine';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  clips: TimelineClip[];
  textOverlays: TextOverlay[];
  aspectRatio: AspectRatioId;
  engineStatus: EngineStatus;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  clips,
  textOverlays,
  aspectRatio,
  engineStatus,
}) => {
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [fps, setFps] = useState<30 | 60>(30);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ExportResultInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!isOpen) return null;

  const handleStartExport = async () => {
    setIsExporting(true);
    setProgress(0);
    setResult(null);
    setErrorMsg(null);

    const controller = new AbortController();
    abortRef.current = controller;

    const settings: ExportSettings = {
      resolution,
      fps,
      aspectRatio,
    };

    try {
      const exported = await exportTimelineVideo(
        clips,
        textOverlays,
        settings,
        (pct) => setProgress(pct),
        controller.signal
      );
      setResult(exported);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor video.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleClose = () => {
    if (isExporting && abortRef.current) {
      abortRef.current.abort();
    }
    setIsExporting(false);
    setProgress(0);
    onClose();
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Ekspor Video</h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup modal ekspor"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="text-xs text-zinc-400 flex items-center justify-between border-b border-zinc-800/80 pb-3">
            <span>Mesin Render</span>
            <span className="text-zinc-200 font-medium">{engineStatus.engineLabel}</span>
          </div>

          {!result && (
            <>
              <div className="space-y-2">
                <span className="block text-xs text-zinc-300 font-medium">Resolusi Output</span>
                <div className="grid grid-cols-2 gap-2">
                  {(['720p', '1080p'] as const).map((res) => (
                    <button
                      key={res}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setResolution(res)}
                      className={`min-h-[44px] rounded-xl text-sm font-medium cursor-pointer transition-colors ${
                        resolution === res
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      {res === '720p' ? '720p HD' : '1080p Full HD'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs text-zinc-300 font-medium">Frame Rate & Rasio</span>
                <div className="grid grid-cols-2 gap-2">
                  {([30, 60] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setFps(rate)}
                      className={`min-h-[44px] rounded-xl text-sm font-timecode cursor-pointer transition-colors ${
                        fps === rate
                          ? 'bg-zinc-800 text-amber-400 border border-amber-500/60 font-semibold'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      {rate} FPS · {aspectRatio}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {isExporting && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  Merender video...
                </span>
                <span className="font-timecode text-amber-400 tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-zinc-950 overflow-hidden border border-zinc-800">
                <div
                  className="h-full bg-amber-500 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-800/60 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {result && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-zinc-950 border border-zinc-800">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1 min-w-0">
                  <p className="font-semibold text-white">Ekspor Selesai</p>
                  <p className="text-zinc-400 truncate">{result.fileName}</p>
                  <p className="text-zinc-500 font-timecode tabular-nums">
                    {formatSize(result.sizeBytes)} · {result.engineUsed}
                  </p>
                </div>
              </div>

              {result.blobUrl && (
                <>
                  <video
                    src={result.blobUrl}
                    controls
                    className="w-full rounded-xl bg-black max-h-48 border border-zinc-800"
                  />
                  <a
                    href={result.blobUrl}
                    download={result.fileName}
                    className="w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh Video</span>
                  </a>
                </>
              )}

              {result.outputPath && (
                <p className="text-xs text-zinc-400 break-all">
                  Tersimpan di perangkat: <span className="text-zinc-200">{result.outputPath}</span>
                </p>
              )}
            </div>
          )}

          {!result && (
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 min-h-[44px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleStartExport}
                disabled={isExporting || clips.length === 0}
                className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-sm font-semibold cursor-pointer"
              >
                {isExporting ? 'Memproses...' : 'Mulai Ekspor'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
