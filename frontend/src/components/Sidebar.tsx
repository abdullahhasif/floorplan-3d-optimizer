import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Home,
  Plus,
  RotateCw,
  Sofa,
  Trash2,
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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      onUploadFile(f);
      e.target.value = '';
    }
  };

  return (
    <aside className="w-80 lg:w-96 shrink-0 h-full bg-slate-900/95 border-r border-slate-800 flex flex-col overflow-hidden">
      {/* Sidebar Tabs */}
      <div className="grid grid-cols-3 gap-1 p-2 bg-slate-950/70 border-b border-slate-800">
        <button
          onClick={() => setTab('plan')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
            tab === 'plan'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileUp className="w-3.5 h-3.5" />
          Upload / Demo
        </button>
        <button
          onClick={() => setTab('rooms')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
            tab === 'rooms'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Home className="w-3.5 h-3.5" />
          Rooms ({analysis?.rooms.length ?? 0})
        </button>
        <button
          onClick={() => setTab('furniture')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
            tab === 'furniture'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sofa className="w-3.5 h-3.5" />
          Fit Check ({furniture.length})
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {tab === 'plan' && (
          <>
            {/* Upload Dropzone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="p-5 rounded-xl border-2 border-dashed border-slate-700 hover:border-indigo-500 bg-slate-950/60 hover:bg-indigo-950/20 cursor-pointer text-center transition"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <FileUp className="w-8 h-8 text-indigo-400 mx-auto mb-2" />
              <div className="text-xs font-semibold text-white">
                Upload 2D Floor Plan (PDF, PNG, JPG)
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Auto-detects walls, doors, windows &amp; extrudes 3D .glb
              </div>
            </div>

            {/* Built-in Architectural PDF Demos */}
            <div>
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Sample Architectural PDFs
              </div>
              <div className="space-y-2">
                {samples.map((s) => (
                  <button
                    key={s.id}
                    disabled={isLoading}
                    onClick={() => onSelectSample(s.id)}
                    className="w-full text-left p-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 hover:border-indigo-500/50 transition"
                  >
                    <div className="text-xs font-semibold text-white">{s.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{s.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {analysis && (
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-400 space-y-1">
                <div className="flex justify-between">
                  <span>Active Detector:</span>
                  <span className="text-indigo-400 font-medium">
                    {analysis.detector_backend === 'segformer_onnx'
                      ? 'SegFormer-B2 ONNX (CubiCasa5k)'
                      : 'Architectural CV + Vector Text'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Detected Structure:</span>
                  <span className="text-slate-200">
                    {analysis.walls.length} walls ·{' '}
                    {analysis.openings.filter((o) => o.kind === 'door').length} doors ·{' '}
                    {analysis.openings.filter((o) => o.kind === 'window').length} windows
                  </span>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'rooms' && analysis && (
          <>
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30">
                <div className="text-[11px] text-indigo-300">Total Usable Area</div>
                <div className="text-lg font-bold text-white mt-0.5">
                  {analysis.total_usable_sqft}{' '}
                  <span className="text-xs font-normal text-indigo-300">sq ft</span>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/70">
                <div className="text-[11px] text-slate-400">Gross Interior Area</div>
                <div className="text-lg font-bold text-slate-200 mt-0.5">
                  {analysis.total_area_sqft}{' '}
                  <span className="text-xs font-normal text-slate-400">sq ft</span>
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-400">
              Usable sq ft subtracts door-swing clearance zones and perimeter wall margins so you see true furnishable space.
            </div>

            {/* Room Breakdown Cards */}
            <div className="space-y-2">
              {analysis.rooms.map((room) => {
                const roomFurn = furniture.filter((f) => f.room_id === room.id);
                return (
                  <div
                    key={room.id}
                    onClick={() => onFocusRoom(room)}
                    className="p-3 rounded-xl bg-slate-800/55 hover:bg-slate-800 border border-slate-700/70 cursor-pointer transition"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: room.color_hex }}
                        />
                        <span className="text-xs font-semibold text-white">{room.name}</span>
                      </div>
                      <span className="text-xs font-bold text-indigo-300">
                        {room.usable_sqft} sq ft
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                      <span>
                        Approx {room.width_ft}&apos; × {room.depth_ft}&apos; ({room.area_sqft} gross)
                      </span>
                      {roomFurn.length > 0 && (
                        <span className="text-emerald-400">{roomFurn.length} items placed</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'furniture' && analysis && (
          <>
            {/* Live Fit Status Banner */}
            <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                {collisions > 0 ? (
                  <>
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    <span className="text-rose-300 font-medium">
                      {collisions} collision{collisions > 1 ? 's' : ''} detected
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
                    <span className="text-emerald-300 font-medium">
                      All {furniture.length} items fit cleanly
                    </span>
                  </>
                )}
              </div>
              {furniture.length > 0 && (
                <button
                  onClick={onClearFurniture}
                  className="text-[11px] text-slate-400 hover:text-rose-400"
                >
                  Clear all
                </button>
              )}
            </div>

            {/* Selected Item Inspector */}
            {selectedItem && (
              <div className="p-3 rounded-xl bg-indigo-950/35 border border-indigo-500/40 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-white">{selectedItem.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {selectedItem.width_ft}&apos; × {selectedItem.depth_ft}&apos; · Rotated{' '}
                      {selectedItem.rotation_deg}°
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onRotateFurniture(selectedItem.id, 45)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                      title="Rotate 45°"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteFurniture(selectedItem.id)}
                      className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300"
                      title="Remove item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {selectedItem.issues.length > 0 ? (
                  <ul className="text-[11px] space-y-0.5 text-amber-300">
                    {selectedItem.issues.map((iss, i) => (
                      <li key={i}>• {iss}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-[11px] text-emerald-400">
                    ✓ Fits room with unobstructed doorways &amp; ≥24&quot; clearance
                  </div>
                )}
              </div>
            )}

            {/* Add Furniture Catalog */}
            <div>
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Add Standard Furniture
              </div>
              <div className="grid grid-cols-2 gap-2">
                {FURNITURE_CATALOG.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => onAddFurniture(cat)}
                    className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 hover:border-indigo-500/50 text-left transition group"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {cat.name}
                      </span>
                      <Plus className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-400 shrink-0" />
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {cat.width_ft}&apos; × {cat.depth_ft}&apos; ({cat.group})
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Placed Items List */}
            {furniture.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Placed Items ({furniture.length})
                </div>
                <div className="space-y-1.5">
                  {furniture.map((item) => {
                    const badge =
                      item.status === 'collision'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : item.status === 'warning'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
                    return (
                      <div
                        key={item.id}
                        onClick={() => onSelectFurniture(item.id)}
                        className={`px-2.5 py-2 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition ${
                          item.id === selectedFurnitureId
                            ? 'bg-indigo-950/50 border-indigo-500'
                            : 'bg-slate-800/40 border-slate-800 hover:bg-slate-800'
                        }`}
                      >
                        <span className="text-slate-200 font-medium truncate">{item.name}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] border ${badge}`}>
                          {item.status === 'collision'
                            ? 'Blocked'
                            : item.status === 'warning'
                            ? 'Tight'
                            : 'Fits'}
                        </span>
                      </div>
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
