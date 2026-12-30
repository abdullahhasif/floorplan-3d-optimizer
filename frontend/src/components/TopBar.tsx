import React from 'react';
import {
  Box,
  Columns,
  Database,
  Download,
  Footprints,
  Layers,
  Wand2,
} from 'lucide-react';
import { FloorPlanAnalysis, ViewMode } from '../types';

interface TopBarProps {
  analysis: FloorPlanAnalysis | null;
  viewMode: ViewMode;
  wallOpacity: number;
  ceilingHeight: number;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeWallOpacity: (val: number) => void;
  onChangeCeilingHeight: (val: number) => void;
  onAutoLayout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  analysis,
  viewMode,
  wallOpacity,
  ceilingHeight,
  onChangeViewMode,
  onChangeWallOpacity,
  onChangeCeilingHeight,
  onAutoLayout,
}) => {
  const modes: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
    { id: 'dollhouse', label: 'Dollhouse', icon: <Box className="w-3.5 h-3.5" /> },
    { id: 'walkthrough', label: 'Walkthrough', icon: <Footprints className="w-3.5 h-3.5" /> },
    { id: 'split', label: 'Split', icon: <Columns className="w-3.5 h-3.5" /> },
    { id: 'plan2d', label: '2D Plan', icon: <Layers className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="h-[52px] px-4 flex items-center justify-between gap-3 bg-[#0f1114] border-b border-[#1f2228] z-30 shrink-0">
      {/* Minimal Architectural Identity */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-7 h-7 rounded-md bg-[#f4f3ef] text-[#0b0c0e] flex items-center justify-center shrink-0">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
            <path
              d="M2.5 2.5H13.5V13.5H2.5V2.5ZM2.5 8.5H8.5V13.5M8.5 2.5V6"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="square"
            />
          </svg>
        </div>
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[13px] font-semibold tracking-tight text-[#f4f3ef] whitespace-nowrap">
            Atelier 3D
          </span>
          {analysis && (
            <>
              <span className="text-[#2f343d] select-none">/</span>
              <span className="text-[12px] text-[#9ea3ae] truncate max-w-[160px] xl:max-w-[220px]">
                {analysis.title}
              </span>
              <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded bg-[#181b20] border border-[#262a31] font-mono-num text-[11px] text-[#d49a6a] whitespace-nowrap">
                {analysis.total_usable_sqft} sq ft
              </span>
            </>
          )}
        </div>
      </div>

      {/* Center Segmented View Switcher */}
      <nav className="flex items-center bg-[#090a0c] p-0.5 rounded-lg border border-[#1f2228] shrink-0">
        {modes.map((m) => {
          const active = viewMode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onChangeViewMode(m.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#1c1f26] text-[#f4f3ef] shadow-sm'
                  : 'text-[#7d828d] hover:text-[#c7cbd4]'
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right Precision Controls & Actions */}
      {analysis && (
        <div className="flex items-center gap-2 shrink-0">
          {viewMode !== 'walkthrough' && viewMode !== 'plan2d' && (
            <div className="hidden 2xl:flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#14171c] border border-[#22262e] text-[11px] whitespace-nowrap">
              <span className="text-[#7d828d]">Walls</span>
              <input
                type="range"
                min={0.2}
                max={1.0}
                step={0.05}
                value={wallOpacity}
                onChange={(e) => onChangeWallOpacity(parseFloat(e.target.value))}
                className="w-14 studio-slider"
              />
            </div>
          )}

          <div className="hidden lg:flex items-center gap-1.5 h-[30px] px-2.5 rounded-md bg-[#14171c] border border-[#22262e] text-[11px] leading-none whitespace-nowrap">
            <span className="text-[#7d828d] leading-none">Ceil</span>
            <select
              value={ceilingHeight}
              onChange={(e) => onChangeCeilingHeight(parseFloat(e.target.value))}
              className="bg-transparent text-[#e5e7eb] font-mono-num font-medium leading-none focus:outline-none cursor-pointer"
            >
              <option className="bg-[#121417]" value={8}>8 ft</option>
              <option className="bg-[#121417]" value={9}>9 ft</option>
              <option className="bg-[#121417]" value={10}>10 ft</option>
              <option className="bg-[#121417]" value={12}>12 ft</option>
            </select>
          </div>

          <button
            onClick={onAutoLayout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#f4f3ef] hover:bg-white text-[#0b0c0e] text-[12px] font-semibold whitespace-nowrap transition-colors"
            title="Auto-place optimal furniture across all rooms"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Auto-Fit
          </button>

          <a
            href={analysis.glb_url}
            download={`${analysis.plan_id}.glb`}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#16191f] hover:bg-[#1f232b] border border-[#262a32] text-[#d1d5db] text-[12px] font-medium whitespace-nowrap transition-colors"
            title="Download 3D glTF (.glb) model"
          >
            <Download className="w-3.5 h-3.5 text-[#9ea3ae]" />
            <span>GLB</span>
          </a>

          <a
            href={`/api/plans/${analysis.plan_id}/vertex-jsonl`}
            download={`${analysis.plan_id}_vertex_search.jsonl`}
            className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#16191f] hover:bg-[#1f232b] border border-[#262a32] text-[#d1d5db] text-[12px] font-medium whitespace-nowrap transition-colors"
            title="Export structured NDJSON for Google Cloud Vertex AI Search"
          >
            <Database className="w-3.5 h-3.5 text-[#d49a6a]" />
            <span>JSONL</span>
          </a>
        </div>
      )}
    </header>
  );
};
