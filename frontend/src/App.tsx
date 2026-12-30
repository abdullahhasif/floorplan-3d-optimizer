import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { evaluateAllFurnitureFit } from './collision';
import { Plan2DView } from './components/Plan2DView';
import { Scene3D } from './components/Scene3D';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import {
  FloorPlanAnalysis,
  FurnitureCatalogItem,
  PlacedFurnitureItem,
  RoomPolygon,
  SampleFloorPlanMeta,
  ViewMode,
} from './types';

export const App: React.FC = () => {
  const [samples, setSamples] = useState<SampleFloorPlanMeta[]>([]);
  const [analysis, setAnalysis] = useState<FloorPlanAnalysis | null>(null);
  const [furniture, setFurniture] = useState<PlacedFurnitureItem[]>([]);
  const [selectedFurnitureId, setSelectedFurnitureId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('dollhouse');
  const [wallOpacity, setWallOpacity] = useState<number>(0.9);
  const [ceilingHeight, setCeilingHeight] = useState<number>(9.0);
  const [showRoomLabels, setShowRoomLabels] = useState<boolean>(true);
  const [showDoorZones, setShowDoorZones] = useState<boolean>(true);
  const [activeTeleportRoom, setActiveTeleportRoom] = useState<RoomPolygon | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applyNewAnalysis = useCallback((data: FloorPlanAnalysis) => {
    setAnalysis(data);
    setCeilingHeight(data.ceiling_height_ft);
    const evaluated = evaluateAllFurnitureFit(
      data.suggested_furniture,
      data.rooms,
      data.walls,
      data.openings
    );
    setFurniture(evaluated);
    setSelectedFurnitureId(null);
    setActiveTeleportRoom(data.rooms[0] ?? null);
  }, []);

  const loadSample = useCallback(
    async (sampleId: string) => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/samples/${sampleId}`, { method: 'POST' });
        if (!res.ok) throw new Error(`Failed loading sample (${res.status})`);
        const data: FloorPlanAnalysis = await res.json();
        applyNewAnalysis(data);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Error loading sample floor plan');
      } finally {
        setIsLoading(false);
      }
    },
    [applyNewAnalysis]
  );

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/samples');
        if (res.ok) {
          const list: SampleFloorPlanMeta[] = await res.json();
          setSamples(list);
          if (list.length > 0) {
            const defaultSample =
              list.find((s) => s.id === 'family_2br_apartment')?.id ?? list[0].id;
            await loadSample(defaultSample);
          }
        }
      } catch (err) {
        console.error(err);
      }
    })();
  }, [loadSample]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selectedFurnitureId || !analysis) return;
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'SELECT'
      ) {
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        setFurniture((prev) =>
          evaluateAllFurnitureFit(
            prev.map((item) =>
              item.id === selectedFurnitureId
                ? { ...item, rotation_deg: (item.rotation_deg + 45) % 360 }
                : item
            ),
            analysis.rooms,
            analysis.walls,
            analysis.openings
          )
        );
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        setFurniture((prev) =>
          evaluateAllFurnitureFit(
            prev.filter((item) => item.id !== selectedFurnitureId),
            analysis.rooms,
            analysis.walls,
            analysis.openings
          )
        );
        setSelectedFurnitureId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFurnitureId, analysis]);

  const handleUploadFile = async (file: File) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('ceiling_height_ft', String(ceilingHeight));
      const res = await fetch('/api/analyze', { method: 'POST', body: form });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `Upload failed (${res.status})`);
      }
      const data: FloorPlanAnalysis = await res.json();
      applyNewAnalysis(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not analyze uploaded floor plan');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRescale = async (newPpf: number, newCeiling: number) => {
    if (!analysis) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/plans/${analysis.plan_id}/rescale`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pixels_per_foot: newPpf,
          ceiling_height_ft: newCeiling,
        }),
      });
      if (!res.ok) throw new Error('Failed updating scale');
      const data: FloorPlanAnalysis = await res.json();
      applyNewAnalysis(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Scale calibration error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleMoveFurniture = (id: string, x_ft: number, z_ft: number) => {
    if (!analysis) return;
    setFurniture((prev) =>
      evaluateAllFurnitureFit(
        prev.map((item) => (item.id === id ? { ...item, x_ft, z_ft } : item)),
        analysis.rooms,
        analysis.walls,
        analysis.openings
      )
    );
  };

  const handleAddFurniture = (cat: FurnitureCatalogItem) => {
    if (!analysis) return;
    const targetRoom = activeTeleportRoom ?? analysis.rooms[0];
    const spawnX = targetRoom ? targetRoom.centroid_ft.x : 0;
    const spawnZ = targetRoom ? targetRoom.centroid_ft.y : 0;
    const newItem: PlacedFurnitureItem = {
      id: `furn_${Date.now().toString(36)}`,
      catalog_id: cat.id,
      name: cat.name,
      room_id: targetRoom?.id ?? null,
      x_ft: spawnX,
      z_ft: spawnZ,
      width_ft: cat.width_ft,
      depth_ft: cat.depth_ft,
      height_ft: cat.height_ft,
      rotation_deg: 0,
      status: 'valid',
      issues: [],
    };
    setFurniture((prev) =>
      evaluateAllFurnitureFit(
        [...prev, newItem],
        analysis.rooms,
        analysis.walls,
        analysis.openings
      )
    );
    setSelectedFurnitureId(newItem.id);
  };

  const handleRotateFurniture = (id: string, deltaDeg: number) => {
    if (!analysis) return;
    setFurniture((prev) =>
      evaluateAllFurnitureFit(
        prev.map((item) =>
          item.id === id
            ? { ...item, rotation_deg: (item.rotation_deg + deltaDeg) % 360 }
            : item
        ),
        analysis.rooms,
        analysis.walls,
        analysis.openings
      )
    );
  };

  const handleDeleteFurniture = (id: string) => {
    if (!analysis) return;
    setFurniture((prev) =>
      evaluateAllFurnitureFit(
        prev.filter((item) => item.id !== id),
        analysis.rooms,
        analysis.walls,
        analysis.openings
      )
    );
    if (selectedFurnitureId === id) setSelectedFurnitureId(null);
  };

  const handleAutoLayout = () => {
    if (!analysis) return;
    setFurniture(
      evaluateAllFurnitureFit(
        analysis.suggested_furniture,
        analysis.rooms,
        analysis.walls,
        analysis.openings
      )
    );
  };

  return (
    <div className="w-screen h-screen flex flex-col bg-[#0b0c0e] text-[#f4f3ef] overflow-hidden">
      <TopBar
        analysis={analysis}
        viewMode={viewMode}
        wallOpacity={wallOpacity}
        ceilingHeight={ceilingHeight}
        onChangeViewMode={setViewMode}
        onChangeWallOpacity={setWallOpacity}
        onChangeCeilingHeight={(h) => {
          setCeilingHeight(h);
          if (analysis) handleRescale(analysis.pixels_per_foot, h);
        }}
        onAutoLayout={handleAutoLayout}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          samples={samples}
          analysis={analysis}
          isLoading={isLoading}
          furniture={furniture}
          selectedFurnitureId={selectedFurnitureId}
          onUploadFile={handleUploadFile}
          onSelectSample={loadSample}
          onAddFurniture={handleAddFurniture}
          onSelectFurniture={setSelectedFurnitureId}
          onRotateFurniture={handleRotateFurniture}
          onDeleteFurniture={handleDeleteFurniture}
          onClearFurniture={() => {
            setFurniture([]);
            setSelectedFurnitureId(null);
          }}
          onFocusRoom={(room) => {
            setActiveTeleportRoom(room);
            if (viewMode === 'plan2d') setViewMode('dollhouse');
          }}
        />

        <main className="flex-1 relative min-w-0 h-full">
          {errorMsg && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-rose-950/90 border border-rose-500/50 text-rose-200 text-[12px] shadow-xl">
              {errorMsg}
            </div>
          )}

          {isLoading && (
            <div className="absolute inset-0 z-30 bg-[#0b0c0e]/75 backdrop-blur-sm flex flex-col items-center justify-center gap-2.5">
              <Loader2 className="w-6 h-6 text-[#d49a6a] animate-spin" />
              <div className="text-[12px] font-medium text-[#d1d5db]">
                Running segmentation &amp; extruding 3D glTF...
              </div>
            </div>
          )}

          {analysis ? (
            viewMode === 'split' ? (
              <div className="w-full h-full grid grid-cols-1 lg:grid-cols-2 divide-x divide-[#1f2228]">
                <Plan2DView
                  analysis={analysis}
                  furniture={furniture}
                  selectedFurnitureId={selectedFurnitureId}
                  isRescaling={isLoading}
                  onApplyCalibration={(ppf) => handleRescale(ppf, ceilingHeight)}
                  onSelectFurniture={setSelectedFurnitureId}
                />
                <Scene3D
                  analysis={analysis}
                  walkthrough={false}
                  wallOpacity={wallOpacity}
                  showRoomLabels={showRoomLabels}
                  showDoorZones={showDoorZones}
                  furniture={furniture}
                  selectedFurnitureId={selectedFurnitureId}
                  activeTeleportRoom={activeTeleportRoom}
                  onSelectFurniture={setSelectedFurnitureId}
                  onMoveFurniture={handleMoveFurniture}
                  onTeleportRoom={setActiveTeleportRoom}
                  onToggleRoomLabels={() => setShowRoomLabels((v) => !v)}
                  onToggleDoorZones={() => setShowDoorZones((v) => !v)}
                />
              </div>
            ) : viewMode === 'plan2d' ? (
              <Plan2DView
                analysis={analysis}
                furniture={furniture}
                selectedFurnitureId={selectedFurnitureId}
                isRescaling={isLoading}
                onApplyCalibration={(ppf) => handleRescale(ppf, ceilingHeight)}
                onSelectFurniture={setSelectedFurnitureId}
              />
            ) : (
              <Scene3D
                analysis={analysis}
                walkthrough={viewMode === 'walkthrough'}
                wallOpacity={wallOpacity}
                showRoomLabels={showRoomLabels}
                showDoorZones={showDoorZones}
                furniture={furniture}
                selectedFurnitureId={selectedFurnitureId}
                activeTeleportRoom={activeTeleportRoom}
                onSelectFurniture={setSelectedFurnitureId}
                onMoveFurniture={handleMoveFurniture}
                onTeleportRoom={setActiveTeleportRoom}
                onToggleRoomLabels={() => setShowRoomLabels((v) => !v)}
                onToggleDoorZones={() => setShowDoorZones((v) => !v)}
              />
            )
          ) : (
            !isLoading && (
              <div className="w-full h-full flex items-center justify-center text-[#7d828d] text-[13px]">
                Upload a 2D floor plan PDF/image or choose a sample on the left to start.
              </div>
            )
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
