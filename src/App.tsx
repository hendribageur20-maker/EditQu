import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Film, ImagePlus, Scissors, SlidersHorizontal, Type } from 'lucide-react';
import { TopBar } from './components/editor/TopBar';
import { ProxyWorkflowPanel } from './components/editor/ProxyWorkflowPanel';
import { VideoPreview } from './components/editor/VideoPreview';
import { TimelineTrack } from './components/editor/TimelineTrack';
import { InspectorPanel } from './components/editor/InspectorPanel';
import { ExportModal } from './components/editor/ExportModal';
import { createTimelineClipFromMedia, STARTER_MEDIA_ASSETS } from './data/starterMedia';
import {
  detectEngineStatus,
  getClipEffectiveDuration,
  getTotalTimelineDuration,
  probeBrowserVideo,
} from './services/videoEngine';
import {
  AspectRatioId,
  EditorTab,
  EngineStatus,
  MediaAsset,
  ProxyPrepareResult,
  TextOverlay,
  TimelineClip,
} from './types';

const MOBILE_TABS: Array<{
  id: EditorTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'proxy', label: 'Potong', icon: Scissors },
  { id: 'timeline', label: 'Timeline', icon: Film },
  { id: 'media', label: 'Media', icon: ImagePlus },
  { id: 'teks', label: 'Teks', icon: Type },
  { id: 'filter', label: 'Filter', icon: SlidersHorizontal },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<EditorTab>('proxy');
  const [mediaLibrary, setMediaLibrary] = useState<MediaAsset[]>(STARTER_MEDIA_ASSETS);
  const [clips, setClips] = useState<TimelineClip[]>(() => [
    createTimelineClipFromMedia(STARTER_MEDIA_ASSETS[0]),
    createTimelineClipFromMedia(STARTER_MEDIA_ASSETS[1]),
  ]);
  const [textOverlays, setTextOverlays] = useState<TextOverlay[]>(() => [
    {
      id: 'txt-initial',
      text: 'Momen Senja & Pagi',
      startSec: 0.5,
      endSec: 4.5,
      xPercent: 50,
      yPercent: 78,
      fontSize: 28,
      color: '#ffffff',
      hasBackdrop: true,
    },
  ]);

  const [selectedClipId, setSelectedClipId] = useState<string | null>(() => null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>('txt-initial');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('16:9');
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({
    isNativeAndroid: false,
    engineLabel: 'Browser Preview (Bridge Kotlin Siap di APK)',
    hardwareAccelerated: false,
  });

  useEffect(() => {
    if (!selectedClipId && clips.length > 0) {
      setSelectedClipId(clips[0].id);
    }
  }, [clips, selectedClipId]);

  useEffect(() => {
    detectEngineStatus().then(setEngineStatus);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const totalDurationSec = useMemo(() => getTotalTimelineDuration(clips), [clips]);

  const lastTickRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isPlaying || totalDurationSec <= 0 || activeTab === 'proxy') {
      lastTickRef.current = null;
      return;
    }

    let frameId = 0;
    const step = (now: number) => {
      if (lastTickRef.current !== null) {
        const dt = (now - lastTickRef.current) / 1000;
        setCurrentTimeSec((prev) => {
          const next = prev + dt;
          if (next >= totalDurationSec) {
            setIsPlaying(false);
            return 0;
          }
          return next;
        });
      }
      lastTickRef.current = now;
      frameId = requestAnimationFrame(step);
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [isPlaying, totalDurationSec, activeTab]);

  useEffect(() => {
    if (currentTimeSec > totalDurationSec) {
      setCurrentTimeSec(Math.max(0, totalDurationSec));
    }
  }, [totalDurationSec, currentTimeSec]);

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) || null,
    [clips, selectedClipId]
  );

  const selectedOverlay = useMemo(
    () => textOverlays.find((o) => o.id === selectedOverlayId) || null,
    [textOverlays, selectedOverlayId]
  );

  const handleImportFiles = async (files: FileList) => {
    setIsImporting(true);
    try {
      const addedAssets: MediaAsset[] = [];
      for (const file of Array.from(files)) {
        const asset = await probeBrowserVideo(file);
        addedAssets.push(asset);
      }
      if (addedAssets.length > 0) {
        setMediaLibrary((prev) => [...addedAssets, ...prev]);
        const newClips = addedAssets.map(createTimelineClipFromMedia);
        setClips((prev) => [...prev, ...newClips]);
        setSelectedClipId(newClips[0].id);
        showToast(`${addedAssets.length} video ditambahkan ke timeline.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengimpor file video.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleAddProxyToTimeline = (proxy: ProxyPrepareResult) => {
    const asset: MediaAsset = {
      id: `proxy-${Date.now()}`,
      name: proxy.displayName,
      sourceType: 'file',
      srcUrl: proxy.proxyPlayableUrl,
      nativeUri: proxy.originalUri,
      thumbnailUrl: '',
      durationSec: Math.max(0.5, Number((proxy.durationMs / 1000).toFixed(2))),
      width: proxy.width,
      height: proxy.height,
    };
    setMediaLibrary((prev) => [asset, ...prev]);
    const newClip = createTimelineClipFromMedia(asset);
    setClips((prev) => [...prev, newClip]);
    setSelectedClipId(newClip.id);
    setActiveTab('timeline');
    showToast(`${proxy.displayName} ditambahkan ke timeline.`);
  };

  const handleAddMediaToTimeline = (asset: MediaAsset) => {
    const newClip = createTimelineClipFromMedia(asset);
    setClips((prev) => [...prev, newClip]);
    setSelectedClipId(newClip.id);
    showToast(`${asset.name} ditambahkan ke timeline.`);
  };

  const handleUpdateClip = (clipId: string, patch: Partial<TimelineClip>) => {
    setClips((prev) => prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)));
  };

  const handleMoveClip = (clipId: string, direction: -1 | 1) => {
    setClips((prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      const targetIdx = idx + direction;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleSplitAtPlayhead = () => {
    let cursor = 0;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const effectiveDur = getClipEffectiveDuration(clip);
      if (currentTimeSec > cursor + 0.2 && currentTimeSec < cursor + effectiveDur - 0.2) {
        const localElapsed = currentTimeSec - cursor;
        const splitSourceTime = Number((clip.trimStartSec + localElapsed * clip.speed).toFixed(2));

        const firstHalf: TimelineClip = {
          ...clip,
          trimEndSec: splitSourceTime,
        };
        const secondHalf: TimelineClip = {
          ...clip,
          id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          trimStartSec: splitSourceTime,
        };

        setClips((prev) => [
          ...prev.slice(0, i),
          firstHalf,
          secondHalf,
          ...prev.slice(i + 1),
        ]);
        setSelectedClipId(secondHalf.id);
        showToast('Klip berhasil dipotong di posisi playhead.');
        return;
      }
      cursor += effectiveDur;
    }
    showToast('Posisikan playhead di tengah klip untuk memotong.');
  };

  const handleDuplicateClip = (clipId: string) => {
    const idx = clips.findIndex((c) => c.id === clipId);
    if (idx < 0) return;
    const dup: TimelineClip = {
      ...clips[idx],
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setClips((prev) => [...prev.slice(0, idx + 1), dup, ...prev.slice(idx + 1)]);
    setSelectedClipId(dup.id);
  };

  const handleToggleMuteClip = (clipId: string) => {
    setClips((prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, muted: !c.muted } : c))
    );
  };

  const handleDeleteClip = (clipId: string) => {
    setClips((prev) => {
      const filtered = prev.filter((c) => c.id !== clipId);
      if (selectedClipId === clipId) {
        setSelectedClipId(filtered[0]?.id ?? null);
      }
      return filtered;
    });
  };

  const handleAddTextOverlay = () => {
    const start = Number(Math.min(Math.max(0, currentTimeSec), Math.max(0, totalDurationSec - 1)).toFixed(1));
    const end = Number(Math.min(Math.max(1, totalDurationSec), start + 3).toFixed(1));
    const newOverlay: TextOverlay = {
      id: `txt-${Date.now()}`,
      text: 'Judul Baru',
      startSec: start,
      endSec: end,
      xPercent: 50,
      yPercent: 76,
      fontSize: 28,
      color: '#ffffff',
      hasBackdrop: true,
    };
    setTextOverlays((prev) => [...prev, newOverlay]);
    setSelectedOverlayId(newOverlay.id);
    setActiveTab('teks');
  };

  const handleUpdateOverlay = (overlayId: string, patch: Partial<TextOverlay>) => {
    setTextOverlays((prev) =>
      prev.map((ov) => (ov.id === overlayId ? { ...ov, ...patch } : ov))
    );
  };

  const handleDeleteOverlay = (overlayId: string) => {
    setTextOverlays((prev) => {
      const filtered = prev.filter((ov) => ov.id !== overlayId);
      if (selectedOverlayId === overlayId) {
        setSelectedOverlayId(filtered[0]?.id ?? null);
      }
      return filtered;
    });
  };

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setIsPlaying(false);
          setActiveTab(tab);
        }}
        onOpenExport={() => {
          setIsPlaying(false);
          setIsExportOpen(true);
        }}
        hasClips={clips.length > 0}
      />

      {activeTab === 'proxy' ? (
        <ProxyWorkflowPanel
          engineStatus={engineStatus}
          onAddProxyToTimeline={handleAddProxyToTimeline}
        />
      ) : (
        <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            <VideoPreview
              clips={clips}
              textOverlays={textOverlays}
              currentTimeSec={currentTimeSec}
              totalDurationSec={totalDurationSec}
              isPlaying={isPlaying}
              aspectRatio={aspectRatio}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onSeekStart={() => {
                setIsPlaying(false);
                setCurrentTimeSec(0);
              }}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onChangeAspectRatio={setAspectRatio}
            />

            <TimelineTrack
              clips={clips}
              textOverlays={textOverlays}
              selectedClipId={selectedClipId}
              selectedOverlayId={selectedOverlayId}
              currentTimeSec={currentTimeSec}
              totalDurationSec={totalDurationSec}
              onSelectClip={(id) => {
                setSelectedClipId(id);
                if (activeTab === 'media' || activeTab === 'teks') {
                  setActiveTab('timeline');
                }
              }}
              onSelectOverlay={(id) => {
                setSelectedOverlayId(id);
                setActiveTab('teks');
              }}
              onSeek={(t) => {
                setIsPlaying(false);
                setCurrentTimeSec(t);
              }}
              onMoveClip={handleMoveClip}
              onSplitClip={handleSplitAtPlayhead}
              onDuplicateClip={handleDuplicateClip}
              onToggleMuteClip={handleToggleMuteClip}
              onDeleteClip={handleDeleteClip}
            />
          </div>

          <InspectorPanel
            activeTab={activeTab}
            mediaLibrary={mediaLibrary}
            selectedClip={selectedClip}
            selectedOverlay={selectedOverlay}
            textOverlays={textOverlays}
            totalDurationSec={totalDurationSec}
            currentTimeSec={currentTimeSec}
            isImporting={isImporting}
            onImportFiles={handleImportFiles}
            onAddMediaToTimeline={handleAddMediaToTimeline}
            onUpdateClip={handleUpdateClip}
            onAddTextOverlay={handleAddTextOverlay}
            onSelectOverlay={setSelectedOverlayId}
            onUpdateOverlay={handleUpdateOverlay}
            onDeleteOverlay={handleDeleteOverlay}
          />
        </main>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden h-14 bg-zinc-950 border-t border-zinc-800 grid grid-cols-5 items-center shrink-0 z-30"
        aria-label="Navigasi Editor Mobile"
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveTab(tab.id);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer transition-colors ${
                isActive ? 'text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Transient Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-medium shadow-xl">
          {toastMessage}
        </div>
      )}

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        clips={clips}
        textOverlays={textOverlays}
        aspectRatio={aspectRatio}
        engineStatus={engineStatus}
      />
    </div>
  );
}
