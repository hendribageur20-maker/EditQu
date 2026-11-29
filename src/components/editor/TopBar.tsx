import React from 'react';
import { Download, Film, ImagePlus, SlidersHorizontal, Type } from 'lucide-react';
import { EditorTab } from '../../types';

interface TopBarProps {
  activeTab: EditorTab;
  onSelectTab: (tab: EditorTab) => void;
  onOpenExport: () => void;
  hasClips: boolean;
}

const TABS: Array<{ id: EditorTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'timeline', label: 'Timeline', icon: Film },
  { id: 'media', label: 'Media', icon: ImagePlus },
  { id: 'teks', label: 'Teks', icon: Type },
  { id: 'filter', label: 'Filter', icon: SlidersHorizontal },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenExport,
  hasClips,
}) => {
  return (
    <header className="h-14 px-4 lg:px-6 bg-zinc-950 border-b border-zinc-800/90 flex items-center justify-between gap-8 shrink-0 z-30">
      {/* Zone 1: Single-line Brand Wordmark */}
      <span className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
        VideoQu
      </span>

      {/* Zone 2: Desktop Single-Line Workspace Links */}
      <nav className="hidden md:flex items-center gap-6" aria-label="Editor Workspace">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`min-h-[40px] px-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? 'text-amber-400 border-amber-400'
                  : 'text-zinc-400 border-transparent hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single Primary Action CTA */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          disabled={!hasClips}
          className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Ekspor Video</span>
        </button>
      </div>
    </header>
  );
};
