import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Plus,
  RotateCw,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { FURNITURE_CATALOG } from '../catalog';
import {
  FloorPlanAnalysis,
  FurnitureCatalogItem,
  PlacedFurnitureItem,
  RoomPolygon,
  SampleFloorPlanMeta,
} from '../types';

interface SidebarProps {
  samples: SampleFloorPlanMeta[];
  analysis: FloorPlanAnalysis | null;
  isLoading: boolean;
  furniture: PlacedFurnitureItem[];
  selectedFurnitureId: string | null;
  onUploadFile: (file: File) => void;
  onSelectSample: (sampleId: string) => void;
  onAddFurniture: (catalogItem: FurnitureCatalogItem) => void;
  onSelectFurniture: (id: string | null) => void;
  onRotateFurniture: (id: string, deltaDeg: number) => void;
  onDeleteFurniture: (id: string) => void;
  onClearFurniture: () => void;
  onFocusRoom: (room: RoomPolygon) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  samples,
  analysis,
  isLoading,
  furniture,
  selectedFurnitureId,
  onUploadFile,
  onSelectSample,
  onAddFurniture,
  onSelectFurniture,
  onRotateFurniture,
  onDeleteFurniture,
  onClearFurniture,
  onFocusRoom,
}) => {
  const [tab, setTab] = useState<'plan' | 'rooms' | 'furniture'>('rooms');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedItem = furniture.find((f) => f.id === selectedFurnitureId) ?? null;
  const collisions = furniture.filter((f) => f.status === 'collision').length;
  const warnings = furniture.filter((f) => f.status === 'warning').length;

  const usableRatio =
    analysis && analysis.total_area_sqft > 0
      ? Math.min(100, Math.round((analysis.total_usable_sqft / analysis.total_area_sqft) * 100))
      : 0;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      onUploadFile(f);
      e.target.value = '';
    }
  };

  return (
    <aside className="w-[310px] lg:w-[336px] shrink-0 h-full bg-[#0f1114] border-r border-[#1f2228] flex flex-col overflow-hidden">
      {/* Hairline Architectural Underline Tabs */}
      <div className="grid grid-cols-3 border-b border-[#1f2228] px-2 pt-1 shrink-0">
        {[
          { id: 'plan' as const, label: 'Upload' },
          { id: 'rooms' as const, label: `Rooms (${analysis?.rooms.length ?? 0})` },
          { id: 'furniture' as const, label: `Fit (${furniture.length})` },
        ].map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`py-2.5 text-[12px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#d49a6a] text-[#f4f3ef]'
                  : 'border-transparent text-[#7d828d] hover:text-[#c7cbd4]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {tab === 'plan' && (
          <>
            {/* Minimal Upload Zone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="group p-5 rounded-lg border border-dashed border-[#2c313a] hover:border-[#d49a6a]/70 bg-[#13161b] hover:bg-[#171a20] cursor-pointer text-center transition-colors"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="w-9 h-9 rounded-full bg-[#1c2028] group-hover:bg-[#d49a6a]/15 flex items-center justify-center mx-auto mb-2.5 transition-colors">
                <Upload className="w-4 h-4 text-[#d49a6a]" />
              </div>
              <div className="text-[12px] font-medium text-[#f4f3ef]">
                Drop floor plan PDF or image
              </div>
              <div className="text-[11px] text-[#7d828d] mt-1">
                PDF, PNG, JPG · Extracts walls, openings &amp; 3D mesh
              </div>
            </div>

            {/* Built-in Sample Plans */}
            <div>
              <div className="text-[10px] font-semibold text-[#6e737e] uppercase tracking-[0.08em] mb-2.5">
                Architectural Samples
              </div>
              <div className="divide-y divide-[#1d2026] border border-[#1f2228] rounded-lg overflow-hidden bg-[#121418]">
                {samples.map((s) => {
                  const isCurrent = analysis?.title === s.title;
                  return (
                    <button
                      key={s.id}
                      disabled={isLoading}
                      onClick={() => onSelectSample(s.id)}
                      className={`w-full text-left px-3.5 py-3 flex items-start justify-between gap-2 transition-colors ${
                        isCurrent ? 'bg-[#1b1e24]' : 'hover:bg-[#171a20]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[12px] font-medium text-[#f4f3ef] flex items-center gap-1.5">
                          <span className="truncate">{s.title}</span>
                          {isCurrent && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#d49a6a] shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-[#7d828d] mt-0.5 line-clamp-1">
                          {s.subtitle}
                        </div>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#5c616b] shrink-0 mt-0.5" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inference Engine Readout */}
            {analysis && (
              <div className="pt-3 border-t border-[#1f2228] space-y-2 text-[11px]">
                <div className="text-[10px] font-semibold text-[#6e737e] uppercase tracking-[0.08em]">
                  Pipeline Diagnostics
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#7d828d]">Model</span>
                  <span className="font-mono-num text-[#d49a6a]">
                    {analysis.detector_backend === 'segformer_onnx'
                      ? 'SegFormer-B2 ONNX'
                      : 'Architectural CV'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#7d828d]">Structure</span>
                  <span className="font-mono-num text-[#d1d5db]">
                    {analysis.walls.length}W ·{' '}
                    {analysis.openings.filter((o) => o.kind === 'door').length}D ·{' '}
                    {analysis.openings.filter((o) => o.kind === 'window').length}Win
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#7d828d]">Scale</span>
                  <span className="font-mono-num text-[#d1d5db]">
                    {analysis.pixels_per_foot} px/ft
                  </span>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'rooms' && analysis && (
          <>
            {/* Editorial Area Summary */}
            <div className="p-3.5 rounded-lg bg-[#13161b] border border-[#1f2228] space-y-3">
              <div className="flex items-baseline justify-between">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.08em] text-[#7d828d]">
                    Usable Area
                  </div>
                  <div className="font-mono-num text-[22px] font-semibold text-[#f4f3ef] leading-tight mt-0.5">
                    {analysis.total_usable_sqft}
                    <span className="text-[11px] font-normal text-[#7d828d] ml-1">sq ft</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-[0.08em] text-[#7d828d]">
                    Gross
                  </div>
                  <div className="font-mono-num text-[14px] text-[#9ea3ae] mt-0.5">
                    {analysis.total_area_sqft}
                  </div>
                </div>
              </div>

              {/* Efficiency bar */}
              <div>
                <div className="flex justify-between text-[10px] text-[#7d828d] mb-1">
                  <span>Furnishable efficiency (excl. door swings)</span>
                  <span className="font-mono-num text-[#d49a6a]">{usableRatio}%</span>
                </div>
                <div className="h-1 rounded-full bg-[#22262e] overflow-hidden">
                  <div
                    className="h-full bg-[#d49a6a] rounded-full transition-all duration-300"
                    style={{ width: `${usableRatio}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Room Schedule Table */}
            <div>
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#6e737e] uppercase tracking-[0.08em] mb-2 px-1">
                <span>Room Schedule</span>
                <span>Usable</span>
              </div>
              <div className="divide-y divide-[#1a1d23] border-y border-[#1f2228]">
                {analysis.rooms.map((room) => {
                  const roomFurn = furniture.filter((f) => f.room_id === room.id);
                  return (
                    <button
                      key={room.id}
                      onClick={() => onFocusRoom(room)}
                      className="w-full py-2.5 px-1.5 flex items-center justify-between hover:bg-[#16191f] text-left transition-colors group"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: room.color_hex }}
                          />
                          <span className="text-[12px] font-medium text-[#e8e7e3] group-hover:text-white truncate">
                            {room.name}
                          </span>
                        </div>
                        <div className="pl-4 mt-0.5 flex items-center gap-2 text-[11px] text-[#7d828d] font-mono-num">
                          <span>
                            {room.width_ft}&apos; × {room.depth_ft}&apos;
                          </span>
                          {roomFurn.length > 0 && (
                            <span className="text-[#9ea3ae] font-sans">
                              · {roomFurn.length} pcs
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num text-[12px] font-medium text-[#f4f3ef]">
                          {room.usable_sqft}
                        </div>
                        <div className="font-mono-num text-[10px] text-[#6e737e]">sq ft</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {tab === 'furniture' && analysis && (
          <>
            {/* Compact Fit Verification Strip */}
            <div className="px-3 py-2.5 rounded-lg bg-[#13161b] border border-[#1f2228] flex items-center justify-between text-[12px]">
              <div className="flex items-center gap-2">
                {collisions > 0 ? (
                  <>
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span className="text-rose-300 font-medium">
                      {collisions} blocked item{collisions > 1 ? 's' : ''}
                    </span>
                  </>
                ) : warnings > 0 ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-amber-300 font-medium">
                      {warnings} tight walkway (&lt;24&quot;)
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-[#e8e7e3] font-medium">
                      {furniture.length} items fit cleanly
                    </span>
                  </>
                )}
              </div>
              {furniture.length > 0 && (
                <button
                  onClick={onClearFurniture}
                  className="text-[11px] text-[#7d828d] hover:text-rose-400 transition-colors"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Selected Furniture Controls */}
            {selectedItem && (
              <div className="p-3 rounded-lg bg-[#16191f] border border-[#d49a6a]/45 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[12px] font-semibold text-[#f4f3ef]">
                      {selectedItem.name}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#8b909a]">
                      {selectedItem.width_ft}&apos; × {selectedItem.depth_ft}&apos; ·{' '}
                      {selectedItem.rotation_deg}°
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onRotateFurniture(selectedItem.id, 45)}
                      className="p-1.5 rounded bg-[#22262e] hover:bg-[#2c313b] text-[#e5e7eb] transition-colors"
                      title="Rotate 45° (Shortcut: R)"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteFurniture(selectedItem.id)}
                      className="p-1.5 rounded bg-[#22262e] hover:bg-rose-950/70 text-[#9ea3ae] hover:text-rose-300 transition-colors"
                      title="Remove (Shortcut: Del)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {selectedItem.issues.length > 0 ? (
                  <ul className="text-[11px] space-y-0.5 text-amber-300/90">
                    {selectedItem.issues.map((iss, i) => (
                      <li key={i}>— {iss}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-[11px] text-emerald-400/90">
                    Clear of walls, door swings &amp; ≥24&quot; walkways
                  </div>
                )}
              </div>
            )}

            {/* Furniture Library */}
            <div>
              <div className="text-[10px] font-semibold text-[#6e737e] uppercase tracking-[0.08em] mb-2">
                Place Real-Scale Furniture
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {FURNITURE_CATALOG.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => onAddFurniture(cat)}
                    className="p-2.5 rounded-md bg-[#13161b] hover:bg-[#1a1e25] border border-[#1f2228] hover:border-[#323741] text-left transition-colors group"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium text-[#e8e7e3] truncate">
                        {cat.name}
                      </span>
                      <Plus className="w-3 h-3 text-[#6e737e] group-hover:text-[#d49a6a] shrink-0" />
                    </div>
                    <div className="font-mono-num text-[10px] text-[#7d828d] mt-0.5">
                      {cat.width_ft}&apos; × {cat.depth_ft}&apos;
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Placed Items Schedule */}
            {furniture.length > 0 && (
              <div>
                <div className="text-[10px] font-semibold text-[#6e737e] uppercase tracking-[0.08em] mb-2">
                  Placed ({furniture.length})
                </div>
                <div className="divide-y divide-[#1a1d23] border-y border-[#1f2228]">
                  {furniture.map((item) => {
                    const dotColor =
                      item.status === 'collision'
                        ? 'bg-rose-400'
                        : item.status === 'warning'
                        ? 'bg-amber-400'
                        : 'bg-emerald-400';
                    const statusLabel =
                      item.status === 'collision'
                        ? 'Blocked'
                        : item.status === 'warning'
                        ? 'Tight'
                        : 'Fits';
                    return (
                      <button
                        key={item.id}
                        onClick={() => onSelectFurniture(item.id)}
                        className={`w-full px-2 py-2 text-[12px] flex items-center justify-between transition-colors ${
                          item.id === selectedFurnitureId
                            ? 'bg-[#1a1e26] text-[#f4f3ef]'
                            : 'text-[#c7cbd4] hover:bg-[#14171c]'
                        }`}
                      >
                        <span className="truncate">{item.name}</span>
                        <span className="flex items-center gap-1.5 text-[11px] text-[#8b909a] shrink-0">
                          <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                          {statusLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
