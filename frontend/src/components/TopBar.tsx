import React from 'react';
import {
  Box,
  Columns,
  Download,
  Eye,
  Footprints,
  Layers,
  Sparkles,
  Database,
} from 'lucide-react';
import { FloorPlanAnalysis, ViewMode } from '../types';

interface TopBarProps {
  analysis: FloorPlanAnalysis | null;
  viewMode: ViewMode;
  wallOpacity: number;
  ceilingHeight: number;
  showRoomLabels: boolean;
  showDoorZones: boolean;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeWallOpacity: (val: number) => void;
  onChangeCeilingHeight: (val: number) => void;
  onToggleRoomLabels: () => void;
  onToggleDoorZones: () => void;
  onAutoLayout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  analysis,
  viewMode,
  wallOpacity,
  ceilingHeight,
  showRoomLabels,
  showDoorZones,
  onChangeViewMode,
  onChangeWallOpacity,
  onChangeCeilingHeight,
  onToggleRoomLabels,
  onToggleDoorZones,
  onAutoLayout,
}) => {
  const modes: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
    { id: 'dollhouse', label: '3D Dollhouse', icon: <Box className="w-3.5 h-3.5" /> },
    { id: 'walkthrough', label: '1st-Person Walk', icon: <Footprints className="w-3.5 h-3.5" /> },
    { id: 'split', label: 'Split 2D + 3D', icon: <Columns className="w-3.5 h-3.5" /> },
    { id: 'plan2d', label: '2D & Scale', icon: <Layers className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="h-14 px-4 flex items-center justify-between gap-4 bg-slate-900/95 border-b border-slate-800 backdrop-blur-md z-30">
      {/* Brand Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
          <Box className="w-4 h-4 text-slate-950 stroke-[2.5]" />
        </div>
        <div className="truncate">
          <div className="text-sm font-bold text-white tracking-tight truncate">
            FloorPlan 3D &amp; Space Optimizer
          </div>
          {analysis && (
            <div className="text-[11px] text-slate-400 truncate">
              {analysis.title} ·{' '}
              <span className="text-indigo-400 font-medium">
                {analysis.total_usable_sqft} usable sq ft
              </span>{' '}
              ({analysis.rooms.length} rooms)
            </div>
          )}
        </div>
      </div>

      {/* View Switcher Pills */}
      <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
        {modes.map((m) => (
          <button
            key={m.id}
            onClick={() => onChangeViewMode(m.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              viewMode === m.id
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {m.icon}
            <span className="hidden md:inline">{m.label}</span>
          </button>
        ))}
      </div>

      {/* 3D Controls & Exports */}
      {analysis && (
        <div className="flex items-center gap-2.5">
          {viewMode !== 'walkthrough' && viewMode !== 'plan2d' && (
            <div className="hidden xl:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-800/70 border border-slate-700/70 text-xs">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-400">Walls</span>
              <input
                type="range"
                min={0.2}
                max={1.0}
                step={0.05}
                value={wallOpacity}
                onChange={(e) => onChangeWallOpacity(parseFloat(e.target.value))}
                className="w-16 accent-indigo-500"
              />
            </div>
          )}

          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/70 border border-slate-700/70 text-xs">
            <span className="text-slate-400">Ceiling</span>
            <select
              value={ceilingHeight}
              onChange={(e) => onChangeCeilingHeight(parseFloat(e.target.value))}
              className="bg-transparent text-slate-200 font-medium focus:outline-none"
            >
              <option className="bg-slate-900" value={8}>8 ft</option>
              <option className="bg-slate-900" value={9}>9 ft</option>
              <option className="bg-slate-900" value={10}>10 ft</option>
              <option className="bg-slate-900" value={12}>12 ft</option>
            </select>
          </div>

          <button
            onClick={onToggleRoomLabels}
            className={`hidden sm:inline-flex px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              showRoomLabels
                ? 'bg-slate-800 border-slate-600 text-slate-200'
                : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
            title="Toggle 3D Room Badges"
          >
            Labels
          </button>

          <button
            onClick={onToggleDoorZones}
            className={`hidden sm:inline-flex px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              showDoorZones
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
            title="Show Door Swing Clearance Zones"
          >
            Door Zones
          </button>

          <button
            onClick={onAutoLayout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow transition"
            title="Auto-place optimal furniture across all rooms"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Auto-Fit
          </button>

          <a
            href={analysis.glb_url}
            download={`${analysis.plan_id}.glb`}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium transition"
            title="Download 3D glTF (.glb) model"
          >
            <Download className="w-3.5 h-3.5" />
            .GLB
          </a>

          <a
            href={`/api/plans/${analysis.plan_id}/vertex-jsonl`}
            download={`${analysis.plan_id}_vertex_search.jsonl`}
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-medium transition"
            title="Export structured JSONL for Google Cloud Vertex AI Search ($1,000 GenAI App Builder credit)"
          >
            <Database className="w-3.5 h-3.5" />
            Vertex JSONL
          </a>
        </div>
      )}
    </header>
  );
};
