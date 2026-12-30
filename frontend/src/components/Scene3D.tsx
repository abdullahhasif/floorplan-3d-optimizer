import React, { useEffect, useMemo, useState } from 'react';
import { Canvas, ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Grid, Html, OrbitControls } from '@react-three/drei';
import { DoorOpen, Tag } from 'lucide-react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FloorPlanAnalysis, PlacedFurnitureItem, RoomPolygon } from '../types';
import { FurnitureMesh3D } from './FurnitureMesh3D';
import { WalkthroughHUD } from './WalkthroughHUD';
import {
  EnhancedWalkthroughController,
  PlayerPose,
  WalkthroughInteriorAtmosphere,
} from './WalkthroughSystem';

interface Scene3DProps {
  analysis: FloorPlanAnalysis;
  walkthrough: boolean;
  wallOpacity: number;
  showRoomLabels: boolean;
  showDoorZones: boolean;
  furniture: PlacedFurnitureItem[];
  selectedFurnitureId: string | null;
  activeTeleportRoom: RoomPolygon | null;
  onSelectFurniture: (id: string | null) => void;
  onMoveFurniture: (id: string, x_ft: number, z_ft: number) => void;
  onTeleportRoom: (room: RoomPolygon) => void;
  onToggleRoomLabels: () => void;
  onToggleDoorZones: () => void;
}

const LoadedArchitecturalGLB: React.FC<{ url: string; wallOpacity: number }> = ({
  url,
  wallOpacity,
}) => {
  const [sceneObj, setSceneObj] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        if (cancelled) return;
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mat = mesh.material as THREE.MeshStandardMaterial;
            const tag = `${mesh.name} ${mesh.parent?.name ?? ''}`;
            if (mat) {
              mat.roughness = 0.82;
              mat.metalness = 0.04;
              mat.side = THREE.DoubleSide;
              if (tag.includes('window_glass')) {
                mat.transparent = true;
                mat.opacity = 0.34;
                mat.depthWrite = false;
                mat.needsUpdate = true;
              }
            }
          }
        });
        setSceneObj(gltf.scene);
      },
      undefined,
      (err) => {
        console.error('Failed loading generated GLB:', err);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    if (!sceneObj) return;
    sceneObj.traverse((child) => {
      const tag = `${child.name} ${child.parent?.name ?? ''}`;
      if ((child as THREE.Mesh).isMesh && tag.includes('structural_walls')) {
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat) {
          const wantTransparent = wallOpacity < 0.99;
          if (mat.transparent !== wantTransparent) {
            mat.transparent = wantTransparent;
            mat.needsUpdate = true;
          }
          mat.opacity = wallOpacity;
        }
      }
    });
  }, [sceneObj, wallOpacity]);

  if (!sceneObj) return null;
  return <primitive object={sceneObj} />;
};

export const Scene3D: React.FC<Scene3DProps> = ({
  analysis,
  walkthrough,
  wallOpacity,
  showRoomLabels,
  showDoorZones,
  furniture,
  selectedFurnitureId,
  activeTeleportRoom,
  onSelectFurniture,
  onMoveFurniture,
  onTeleportRoom,
  onToggleRoomLabels,
  onToggleDoorZones,
}) => {
  const [dragState, setDragState] = useState<{
    id: string;
    offsetX: number;
    offsetZ: number;
  } | null>(null);

  const [eyeHeightFt, setEyeHeightFt] = useState<number>(5.3);
  const [autoTour, setAutoTour] = useState<boolean>(false);
  const [spawnTrigger, setSpawnTrigger] = useState<number>(0);

  const spawnRoom = activeTeleportRoom ?? analysis.rooms[0] ?? null;
  const [playerPose, setPlayerPose] = useState<PlayerPose>(() => ({
    x: spawnRoom?.centroid_ft.x ?? 0,
    z: spawnRoom?.centroid_ft.y ?? 0,
    yaw: 0,
    currentRoom: spawnRoom,
  }));

  // Reset walkthrough state cleanly whenever switching modes or loading a new plan
  useEffect(() => {
    setAutoTour(false);
    setSpawnTrigger(0);
    const first = activeTeleportRoom ?? analysis.rooms[0] ?? null;
    if (first) {
      setPlayerPose({
        x: first.centroid_ft.x,
        z: first.centroid_ft.y,
        yaw: 0,
        currentRoom: first,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkthrough, analysis.plan_id]);

  const doors = useMemo(
    () => analysis.openings.filter((o) => o.kind === 'door'),
    [analysis.openings]
  );

  const handleFloorMove = (e: ThreeEvent<PointerEvent>) => {
    if (!dragState) return;
    e.stopPropagation();
    const nx = Number((e.point.x + dragState.offsetX).toFixed(2));
    const nz = Number((e.point.z + dragState.offsetZ).toFixed(2));
    onMoveFurniture(dragState.id, nx, nz);
  };

  const handleFloorUp = () => {
    if (dragState) setDragState(null);
  };

  const handleJumpToRoom = (room: RoomPolygon) => {
    setAutoTour(false);
    onTeleportRoom(room);
    setSpawnTrigger((c) => c + 1);
  };

  return (
    <div className="relative w-full h-full bg-[#0b0c0e] select-none">
      <Canvas
        shadows
        camera={{ position: [0, 34, 28], fov: walkthrough ? 64 : 42, near: 0.1, far: 300 }}
        onPointerMissed={() => {
          if (!walkthrough) onSelectFurniture(null);
        }}
      >
        {walkthrough ? (
          <WalkthroughInteriorAtmosphere analysis={analysis} />
        ) : (
          <color attach="background" args={['#0b0c0e']} />
        )}

        {/* Instant Local Architectural Studio Lighting */}
        <ambientLight intensity={walkthrough ? 0.52 : 0.72} color="#f5f3ee" />
        <hemisphereLight args={['#eef2f6', '#24272c', walkthrough ? 0.55 : 0.65]} />
        <directionalLight
          position={[24, 42, 20]}
          intensity={walkthrough ? 1.15 : 1.45}
          color="#fffaf0"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-35}
          shadow-camera-right={35}
          shadow-camera-top={35}
          shadow-camera-bottom={-35}
          shadow-bias={-0.0004}
        />
        <directionalLight position={[-22, 24, -18]} intensity={0.45} color="#cbd5e1" />

        {/* Architectural Drafting Grid (Dollhouse mode only) */}
        {!walkthrough && (
          <Grid
            position={[0, -0.19, 0]}
            args={[120, 120]}
            cellSize={1}
            cellThickness={0.45}
            cellColor="#191c22"
            sectionSize={5}
            sectionThickness={0.9}
            sectionColor="#272b33"
            fadeDistance={85}
            infiniteGrid
          />
        )}

        {/* Extruded 3D Building (.glb) */}
        <LoadedArchitecturalGLB
          url={analysis.glb_url}
          wallOpacity={walkthrough ? 1.0 : wallOpacity}
        />

        {/* Door Swing Clearance Zones (Dollhouse mode) */}
        {showDoorZones &&
          !walkthrough &&
          doors.map((door) => {
            const radius = Math.max(door.width_ft * 0.88, 2.5);
            return (
              <mesh
                key={door.id}
                position={[door.center_ft.x, 0.095, door.center_ft.y]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <circleGeometry args={[radius, 32]} />
                <meshBasicMaterial color="#d49a6a" transparent opacity={0.14} />
              </mesh>
            );
          })}

        {/* Interactive 3D Furniture */}
        {furniture.map((item) => (
          <FurnitureMesh3D
            key={item.id}
            item={item}
            selected={item.id === selectedFurnitureId}
            interactive={!walkthrough}
            onSelect={onSelectFurniture}
            onStartDrag={(id, offsetX, offsetZ) => setDragState({ id, offsetX, offsetZ })}
          />
        ))}

        {/* Floor Drag Plane (Dollhouse mode) */}
        {dragState && !walkthrough && (
          <mesh
            position={[0, 0.09, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            onPointerMove={handleFloorMove}
            onPointerUp={handleFloorUp}
          >
            <planeGeometry args={[250, 250]} />
            <meshBasicMaterial transparent opacity={0} />
          </mesh>
        )}

        {/* Minimal Floating Room Micro-Tags (Dollhouse mode) */}
        {showRoomLabels &&
          !walkthrough &&
          analysis.rooms.map((room) => (
            <Html
              key={room.id}
              position={[room.centroid_ft.x, 1.8, room.centroid_ft.y]}
              center
              distanceFactor={38}
              zIndexRange={[100, 0]}
            >
              <div className="pointer-events-none px-2.5 py-1 rounded bg-[#0f1114]/92 border border-[#323741] backdrop-blur-md text-center whitespace-nowrap shadow-xl">
                <div className="text-[11px] font-medium text-[#f4f3ef] leading-tight">
                  {room.name}
                </div>
                <div className="font-mono-num text-[9.5px] text-[#d49a6a] leading-tight mt-0.5">
                  {room.usable_sqft} ft²
                </div>
              </div>
            </Html>
          ))}

        {!walkthrough ? (
          <OrbitControls
            makeDefault
            enabled={!dragState}
            maxPolarAngle={Math.PI * 0.48}
            minDistance={6}
            maxDistance={95}
            target={[0, 1.5, 0]}
          />
        ) : (
          <EnhancedWalkthroughController
            analysis={analysis}
            spawnRoom={spawnRoom}
            spawnTrigger={spawnTrigger}
            eyeHeightFt={eyeHeightFt}
            autoTour={autoTour}
            onStopAutoTour={() => setAutoTour(false)}
            onPoseUpdate={setPlayerPose}
          />
        )}

        {!walkthrough && (
          <ContactShadows
            position={[0, -0.18, 0]}
            opacity={0.45}
            scale={80}
            blur={2.2}
            far={20}
          />
        )}
      </Canvas>

      {/* HUD Overlays */}
      {walkthrough ? (
        <WalkthroughHUD
          analysis={analysis}
          pose={playerPose}
          eyeHeightFt={eyeHeightFt}
          autoTour={autoTour}
          onToggleEyeHeight={() => setEyeHeightFt((h) => (h > 4.5 ? 3.8 : 5.3))}
          onToggleAutoTour={() => setAutoTour((v) => !v)}
          onJumpToRoom={handleJumpToRoom}
        />
      ) : (
        <>
          <div className="absolute bottom-3.5 left-4 px-3 py-1.5 rounded-md bg-[#0f1114]/80 border border-[#1f2228] backdrop-blur-sm text-[11px] text-[#7d828d] pointer-events-none">
            Drag furniture to test fit · <span className="text-emerald-400">Fits</span> ·{' '}
            <span className="text-amber-400">&lt;24&quot;</span> ·{' '}
            <span className="text-rose-400">Blocked</span> ·{' '}
            <span className="text-[#c7cbd4]">R</span> rotate
          </div>

          <div className="absolute bottom-3.5 right-4 flex items-center gap-1.5 z-20">
            <button
              onClick={onToggleRoomLabels}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium border backdrop-blur-sm transition-colors ${
                showRoomLabels
                  ? 'bg-[#1a1d24]/90 border-[#333842] text-[#f4f3ef]'
                  : 'bg-[#0f1114]/75 border-[#1f2228] text-[#6e737e] hover:text-[#b5bac4]'
              }`}
            >
              <Tag className="w-3 h-3" />
              Labels
            </button>
            <button
              onClick={onToggleDoorZones}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium border backdrop-blur-sm transition-colors ${
                showDoorZones
                  ? 'bg-[#1a1d24]/90 border-[#d49a6a]/50 text-[#d49a6a]'
                  : 'bg-[#0f1114]/75 border-[#1f2228] text-[#6e737e] hover:text-[#b5bac4]'
              }`}
            >
              <DoorOpen className="w-3 h-3" />
              Door Zones
            </button>
          </div>
        </>
      )}
    </div>
  );
};
