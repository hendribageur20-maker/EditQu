import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Loader2,
  Pause,
  Play,
  Scissors,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AspectRatioId,
  CleanupProxiesResult,
  EngineStatus,
  OriginalSegmentExportResult,
  ProxyPrepareResult,
  StorageCheckResult,
} from '../../types';
import {
  checkAvailableStorage,
  cleanupProxies,
  exportSegmentFromOriginal,
  formatBytes,
  formatTimecode,
  isNativeAndroid,
  pickVideoNative,
  prepareProxyAndAudio,
} from '../../services/videoEngine';

interface ProxyWorkflowPanelProps {
  engineStatus: EngineStatus;
  onAddProxyToTimeline?: (proxy: ProxyPrepareResult) => void;
}

const ASPECT_RATIOS: AspectRatioId[] = ['9:16', '16:9', '1:1', '4:5'];

export const ProxyWorkflowPanel: React.FC<ProxyWorkflowPanelProps> = ({
  engineStatus,
  onAddProxyToTimeline,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Storage & Proxy States
  const [storageInfo, setStorageInfo] = useState<StorageCheckResult | null>(null);
  const [isCheckingStorage, setIsCheckingStorage] = useState(false);

  const [manualUri, setManualUri] = useState('');
  const [isPreparingProxy, setIsPreparingProxy] = useState(false);
  const [proxyProgress, setProxyProgress] = useState(0);
  const [proxyStepMessage, setProxyStepMessage] = useState('');
  const [proxyData, setProxyData] = useState<ProxyPrepareResult | null>(null);

  // Preview Playback States
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);

  // Trim & Export States
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('9:16');
  const [startMs, setStartMs] = useState(0);
  const [endMs, setEndMs] = useState(0);
  const [fastCopy, setFastCopy] = useState(true);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStepMessage, setExportStepMessage] = useState('');
  const [exportResult, setExportResult] = useState<OriginalSegmentExportResult | null>(null);

  const [cleanupResult, setCleanupResult] = useState<CleanupProxiesResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refreshStorage = async () => {
    setIsCheckingStorage(true);
    try {
      const info = await checkAvailableStorage();
      setStorageInfo(info);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `Gagal mengecek ruang simpan: ${err.message}`
          : 'Gagal mengecek ruang simpan.'
      );
    } finally {
      setIsCheckingStorage(false);
    }
  };

  useEffect(() => {
    refreshStorage();
  }, []);

  const runPrepareProxy = async (uriOrPath: string, displayName?: string, browserFile?: File) => {
    setErrorMessage(null);
    setCleanupResult(null);
    setExportResult(null);
    setIsPreparingProxy(true);
    setProxyProgress(5);
    setProxyStepMessage('Mengecek ruang penyimpanan...');

    try {
      const storage = await checkAvailableStorage();
      setStorageInfo(storage);
      if (!storage.sufficientForEditing) {
        throw new Error(
          `Ruang penyimpanan hampir penuh (${storage.availableMb} MB tersisa). Kosongkan minimal 150 MB sebelum memproses video.`
        );
      }

      setProxyStepMessage('Menyiapkan proxy 480p & ekstraksi audio...');
      const prepared = await prepareProxyAndAudio(uriOrPath, {
        displayName,
        browserFile,
        onProgress: (pct, msg) => {
          setProxyProgress(pct);
          if (msg) setProxyStepMessage(msg);
        },
      });

      setProxyData(prepared);
      setStartMs(0);
      setEndMs(Math.max(1000, prepared.durationMs));
      setCurrentSec(0);
      setIsPlaying(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menyiapkan file proxy.'
      );
    } finally {
      setIsPreparingProxy(false);
    }
  };

  const handlePickVideo = async () => {
    setErrorMessage(null);
    if (isNativeAndroid()) {
      try {
        const picked = await pickVideoNative();
        setManualUri(picked.uri);
        await runPrepareProxy(picked.uri, picked.displayName);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memilih video dari galeri.';
        if (!msg.toLowerCase().includes('dibatalkan')) {
          setErrorMessage(msg);
        }
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleBrowserFileSelected = async (file: File) => {
    await runPrepareProxy(file.name, file.name, file);
  };

  const handleTogglePlay = () => {
    const vid = videoRef.current;
    if (!vid || !proxyData) return;
    if (vid.paused) {
      if (vid.currentTime < startMs / 1000 || vid.currentTime >= endMs / 1000) {
        vid.currentTime = startMs / 1000;
      }
      vid.play().catch((e) => {
        setErrorMessage(`Gagal memutar preview proxy: ${e?.message || 'Error pemutaran'}`);
      });
    } else {
      vid.pause();
    }
  };

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    setCurrentSec(vid.currentTime);
    if (endMs > startMs && vid.currentTime * 1000 >= endMs) {
      vid.pause();
      vid.currentTime = startMs / 1000;
      setIsPlaying(false);
    }
  };

  const handleExportFromOriginal = async () => {
    if (!proxyData) return;
    setErrorMessage(null);
    setExportResult(null);
    setIsExporting(true);
    setExportProgress(5);
    setExportStepMessage(
      fastCopy
        ? 'Memotong langsung dari video asli (Fast Copy)...'
        : `Merender ulang dari video asli ke rasio ${aspectRatio}...`
    );

    try {
      const res = await exportSegmentFromOriginal(
        {
          originalUri: proxyData.originalUri,
          startMs,
          endMs,
          aspectRatio,
          fastCopy,
        },
        {
          onProgress: (pct, msg) => {
            setExportProgress(pct);
            if (msg) setExportStepMessage(msg);
          },
        }
      );
      setExportResult(res);
      refreshStorage();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal mengekspor potongan dari video asli.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleCleanupProxies = async () => {
    setErrorMessage(null);
    try {
      const pathsToClean: string[] = [];
      if (proxyData?.proxyFilePath) pathsToClean.push(proxyData.proxyFilePath);
      if (proxyData?.audioFilePath) pathsToClean.push(proxyData.audioFilePath);

      const res = await cleanupProxies(pathsToClean);
      setCleanupResult(res);
      setProxyData(null);
      setIsPlaying(false);
      setCurrentSec(0);
      refreshStorage();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal membersihkan file proxy sementara.'
      );
    }
  };

  const durationSec = proxyData ? Math.max(0.5, proxyData.durationMs / 1000) : 0;
  const clipDurationSec = Math.max(0, (endMs - startMs) / 1000);

  const previewFrameClass = (() => {
    switch (aspectRatio) {
      case '9:16':
        return 'aspect-[9/16] max-h-[340px] w-auto';
      case '1:1':
        return 'aspect-square max-h-[320px] w-auto';
      case '4:5':
        return 'aspect-[4/5] max-h-[330px] w-auto';
      case '16:9':
      default:
        return 'aspect-video w-full max-w-[660px] max-h-[340px]';
    }
  })();

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-zinc-950 p-4 lg:p-6">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left / Top Column: Preview Player + Storage & File Picker */}
        <div className="lg:col-span-7 space-y-4">
          {/* Storage & Source Picker Card */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Alur Proxy & Potong Video Asli
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Mesin: {engineStatus.engineLabel}
                </p>
              </div>

              <button
                type="button"
                onClick={handlePickVideo}
                disabled={isPreparingProxy}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                <span>{isPreparingProxy ? 'Memproses...' : 'Pilih Video Asli'}</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    handleBrowserFileSelected(file);
                    e.target.value = '';
                  }
                }}
              />
            </div>

            {/* Native URI Manual Input (useful on Android debugging) */}
            {isNativeAndroid() && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={manualUri}
                  onChange={(e) => setManualUri(e.target.value)}
                  placeholder="Atau tempel content:// / path file video asli..."
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:border-amber-500 outline-none"
                />
                <button
                  type="button"
                  disabled={!manualUri.trim() || isPreparingProxy}
                  onClick={() => runPrepareProxy(manualUri.trim())}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100 whitespace-nowrap cursor-pointer"
                >
                  Proses URI
                </button>
              </div>
            )}

            {/* Storage & Process Status Row */}
            <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-zinc-300">
                <HardDrive className="w-4 h-4 text-zinc-400 shrink-0" />
                <span>Sisa Ruang Simpan:</span>
                <span className="font-timecode font-semibold text-white tabular-nums">
                  {storageInfo ? `${storageInfo.availableMb.toLocaleString('id-ID')} MB` : '...'}
                </span>
                {storageInfo && (
                  <span
                    className={
                      storageInfo.sufficientForEditing ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    · {storageInfo.sufficientForEditing ? 'Aman' : 'Ruang Rendah'}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={refreshStorage}
                disabled={isCheckingStorage}
                className="min-h-[36px] px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300 text-xs cursor-pointer"
              >
                {isCheckingStorage ? 'Mengecek...' : 'Cek Ulang Ruang'}
              </button>
            </div>

            {/* Proxy Creation Progress */}
            {isPreparingProxy && (
              <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-200 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                    {proxyStepMessage || 'Menyiapkan file proxy...'}
                  </span>
                  <span className="font-timecode text-amber-400 tabular-nums">
                    {proxyProgress}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-950 overflow-hidden border border-zinc-800">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{ width: `${proxyProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Metadata Readout after Proxy Ready */}
            {proxyData && (
              <div className="pt-3 border-t border-zinc-800/80 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-100 truncate max-w-[260px]">
                    {proxyData.displayName}
                  </span>
                  <div className="flex items-center gap-2 text-zinc-400 font-timecode tabular-nums">
                    <span>
                      Asli {proxyData.width}x{proxyData.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Proxy {proxyData.proxyWidth}x{proxyData.proxyHeight}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTimecode(proxyData.durationMs / 1000)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-400">
                  <span className="flex items-center gap-1.5">
                    {proxyData.hasAudio ? (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400 font-medium">
                          Audio Terdeteksi
                        </span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
                        <span className="text-zinc-400">
                          Tanpa Suara (Silent — ekstraksi audio dilewati)
                        </span>
                      </>
                    )}
                  </span>

                  {onAddProxyToTimeline && (
                    <button
                      type="button"
                      onClick={() => onAddProxyToTimeline(proxyData)}
                      className="min-h-[34px] px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer"
                    >
                      Buka di Timeline
                    </button>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800/80 text-[11px] font-timecode text-zinc-400 space-y-1 break-all">
                  <div>Proxy: {proxyData.proxyFilePath}</div>
                  {proxyData.audioFilePath && <div>Audio: {proxyData.audioFilePath}</div>}
                </div>
              </div>
            )}
          </div>

          {/* Proxy Video Player */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-center bg-black rounded-xl border border-zinc-800 min-h-[240px] p-3 overflow-hidden">
              {proxyData ? (
                <div
                  className={`relative bg-black rounded-lg overflow-hidden flex items-center justify-center ${previewFrameClass}`}
                >
                  <video
                    ref={videoRef}
                    src={proxyData.proxyPlayableUrl}
                    playsInline
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={handleTimeUpdate}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center py-8 px-4 text-zinc-500">
                  <Film className="w-9 h-9 mb-2 text-zinc-600" />
                  <p className="text-sm font-medium text-zinc-300">
                    Belum Ada Video Proxy Dimuat
                  </p>
                  <p className="text-xs text-zinc-500 mt-1 max-w-sm">
                    Pilih video asli terlebih dahulu. Aplikasi akan membuat file proxy ringan
                    untuk preview lancar tanpa mengubah file asli Anda.
                  </p>
                </div>
              )}
            </div>

            {/* Player Transport Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  disabled={!proxyData}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? 'Jeda' : 'Putar Proxy'}</span>
                </button>

                <button
                  type="button"
                  disabled={!proxyData}
                  onClick={() => {
                    const nextStart = Math.min(Math.round(currentSec * 1000), Math.max(0, endMs - 200));
                    setStartMs(nextStart);
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 disabled:opacity-40 text-xs text-zinc-200 cursor-pointer"
                >
                  Set Awal
                </button>

                <button
                  type="button"
                  disabled={!proxyData}
                  onClick={() => {
                    const nextEnd = Math.max(Math.round(currentSec * 1000), startMs + 200);
                    setEndMs(Math.min(proxyData?.durationMs || nextEnd, nextEnd));
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 disabled:opacity-40 text-xs text-zinc-200 cursor-pointer"
                >
                  Set Akhir
                </button>
              </div>

              <div className="font-timecode text-xs text-zinc-300 tabular-nums">
                <span className="text-amber-400 font-semibold">{formatTimecode(currentSec)}</span>
                <span className="text-zinc-600 mx-1">/</span>
                <span>{formatTimecode(durationSec)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right / Bottom Column: Cut Range, Aspect Ratio, Mode & Export */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-5">
            <h3 className="text-sm font-semibold text-white">
              Pengaturan Potong & Ekspor Video Asli
            </h3>

            {/* Aspect Ratio Picker */}
            <div className="space-y-2">
              <span className="block text-xs text-zinc-300 font-medium">Rasio Layar</span>
              <div className="grid grid-cols-4 gap-2">
                {ASPECT_RATIOS.map((ratio) => {
                  const active = aspectRatio === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`min-h-[44px] rounded-xl text-xs font-timecode font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      {ratio}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Trim Range Sliders */}
            <div className="space-y-3.5 pt-2 border-t border-zinc-800/80">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 font-medium">Rentang Potong</span>
                <span className="font-timecode text-amber-400 tabular-nums">
                  Durasi: {clipDurationSec.toFixed(1)}d
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Waktu Awal</span>
                  <span className="font-timecode text-zinc-200 tabular-nums">
                    {formatTimecode(startMs / 1000)} ({startMs} ms)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, endMs - 200)}
                  step={100}
                  disabled={!proxyData}
                  value={startMs}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setStartMs(val);
                    if (videoRef.current) videoRef.current.currentTime = val / 1000;
                  }}
                  className="w-full accent-amber-500 cursor-pointer disabled:opacity-40"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Waktu Akhir</span>
                  <span className="font-timecode text-zinc-200 tabular-nums">
                    {formatTimecode(endMs / 1000)} ({endMs} ms)
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.min(proxyData?.durationMs || 0, startMs + 200)}
                  max={proxyData?.durationMs || 1000}
                  step={100}
                  disabled={!proxyData}
                  value={endMs}
                  onChange={(e) => setEndMs(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer disabled:opacity-40"
                />
              </div>
            </div>

            {/* Fast Copy vs Aspect Ratio Re-encode */}
            <div className="space-y-2 pt-2 border-t border-zinc-800/80">
              <span className="block text-xs text-zinc-300 font-medium">Mode Pemotongan</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFastCopy(true)}
                  className={`min-h-[48px] p-3 rounded-xl text-left border cursor-pointer transition-colors ${
                    fastCopy
                      ? 'bg-zinc-800 border-amber-500 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold">Potong Cepat (Fast Copy)</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    Tanpa re-encode, sangat cepat
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFastCopy(false)}
                  className={`min-h-[48px] p-3 rounded-xl text-left border cursor-pointer transition-colors ${
                    !fastCopy
                      ? 'bg-zinc-800 border-amber-500 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold">Sesuaikan Rasio</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    Re-encode ke {aspectRatio} HD
                  </div>
                </button>
              </div>
            </div>

            {/* Primary Export & Cleanup Actions */}
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={!proxyData || isExporting || endMs <= startMs}
                onClick={handleExportFromOriginal}
                className="w-full min-h-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Scissors className="w-4 h-4" />
                )}
                <span>
                  {isExporting
                    ? 'Mengekspor dari Video Asli...'
                    : 'Export Potongan dari Video Asli'}
                </span>
              </button>

              <button
                type="button"
                disabled={isPreparingProxy || isExporting}
                onClick={handleCleanupProxies}
                className="w-full min-h-[44px] px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>Bersihkan Proxy</span>
              </button>
            </div>

            {/* Export Progress Bar */}
            {isExporting && (
              <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">{exportStepMessage}</span>
                  <span className="font-timecode text-amber-400 tabular-nums">
                    {exportProgress}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-950 overflow-hidden border border-zinc-800">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Error Alert */}
            {errorMessage && (
              <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-800/70 flex items-start gap-2.5 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5 break-words min-w-0">
                  <div className="font-semibold text-rose-100">Terjadi Kendala</div>
                  <div>{errorMessage}</div>
                </div>
              </div>
            )}

            {/* Cleanup Feedback */}
            {cleanupResult && (
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300">
                Cache dibersihkan: {cleanupResult.deletedCount} file sementara dihapus (
                {formatBytes(cleanupResult.freedBytes)}).
              </div>
            )}

            {/* Export Result */}
            {exportResult && (
              <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1 min-w-0">
                    <div className="font-semibold text-white">
                      Potongan Video Asli Berhasil Diekspor
                    </div>
                    <div className="text-zinc-400 font-timecode tabular-nums">
                      {formatBytes(exportResult.sizeBytes)} · {(exportResult.durationMs / 1000).toFixed(1)}d · {exportResult.modeUsed}
                    </div>
                    <div className="text-[11px] font-timecode text-zinc-500 break-all">
                      {exportResult.outputPath || exportResult.outputUri}
                    </div>
                  </div>
                </div>

                {exportResult.playableUrl && (
                  <video
                    src={exportResult.playableUrl}
                    controls
                    className="w-full rounded-lg bg-black max-h-40 border border-zinc-800"
                  />
                )}

                {exportResult.playableUrl && !isNativeAndroid() && (
                  <a
                    href={exportResult.playableUrl}
                    download={exportResult.fileName}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh Hasil Potongan</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
