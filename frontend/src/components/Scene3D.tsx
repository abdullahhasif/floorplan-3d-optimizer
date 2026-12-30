import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Grid, Html, OrbitControls } from '@react-three/drei';
import { DoorOpen, Tag } from 'lucide-react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  FloorPlanAnalysis,
  OpeningItem,
  PlacedFurnitureItem,
  RoomPolygon,
  WallSegment,
} from '../types';
import { FurnitureMesh3D } from './FurnitureMesh3D';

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

const FirstPersonController: React.FC<{
  enabled: boolean;
  walls: WallSegment[];
  openings: OpeningItem[];
  spawnRoom: RoomPolygon | null;
}> = ({ enabled, walls, openings, spawnRoom }) => {
  const { camera, gl } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const yawPitch = useRef<{ yaw: number; pitch: number }>({ yaw: 0, pitch: -0.05 });
  const isLooking = useRef(false);
  const lastMouse = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const doors = useMemo(() => openings.filter((o) => o.kind === 'door'), [openings]);

  useEffect(() => {
    if (!enabled) return;
    camera.rotation.order = 'YXZ';
    if (spawnRoom) {
      camera.position.set(spawnRoom.centroid_ft.x, 5.3, spawnRoom.centroid_ft.y);
    } else {
      camera.position.set(0, 5.3, 0);
    }
    camera.rotation.set(yawPitch.current.pitch, yawPitch.current.yaw, 0, 'YXZ');
  }, [enabled, spawnRoom, camera]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    const dom = gl.domElement;
    const onPointerDown = (e: PointerEvent) => {
      isLooking.current = true;
      lastMouse.current = { x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isLooking.current) return;
      const dx = e.clientX - lastMouse.current.x;
      const dy = e.clientY - lastMouse.current.y;
      lastMouse.current = { x: e.clientX, y: e.clientY };
      yawPitch.current.yaw -= dx * 0.0042;
      yawPitch.current.pitch = Math.max(
        -1.15,
        Math.min(1.15, yawPitch.current.pitch - dy * 0.0038)
      );
      camera.rotation.set(yawPitch.current.pitch, yawPitch.current.yaw, 0, 'YXZ');
    };
    const onPointerUp = () => {
      isLooking.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      keys.current = {};
    };
  }, [enabled, camera, gl]);

  useFrame((_, delta) => {
    if (!enabled) return;
    const k = keys.current;
    const forward = (k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0);
    const strafe = (k['KeyD'] || k['ArrowRight'] ? 1 : 0) - (k['KeyA'] || k['ArrowLeft'] ? 1 : 0);

    if (k['KeyQ']) {
      yawPitch.current.yaw += 1.8 * delta;
      camera.rotation.set(yawPitch.current.pitch, yawPitch.current.yaw, 0, 'YXZ');
    }
    if (k['KeyE']) {
      yawPitch.current.yaw -= 1.8 * delta;
      camera.rotation.set(yawPitch.current.pitch, yawPitch.current.yaw, 0, 'YXZ');
    }

    if (forward === 0 && strafe === 0) return;

    const speed = (k['ShiftLeft'] || k['ShiftRight'] ? 15.0 : 9.5) * Math.min(delta, 0.05);
    const yaw = yawPitch.current.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    let moveX = fx * forward + rx * strafe;
    let moveZ = fz * forward + rz * strafe;
    const len = Math.hypot(moveX, moveZ) || 1;
    moveX = (moveX / len) * speed;
    moveZ = (moveZ / len) * speed;

    const canStandAt = (nx: number, nz: number) => {
      for (const d of doors) {
        if (Math.hypot(nx - d.center_ft.x, nz - d.center_ft.y) <= d.width_ft * 0.52) {
          return true;
        }
      }
      for (const w of walls) {
        const dist = pointToSegDist(nx, nz, w.start_ft.x, w.start_ft.y, w.end_ft.x, w.end_ft.y);
        if (dist < w.thickness_ft * 0.5 + 0.55) {
          return false;
        }
      }
      return true;
    };

    const curX = camera.position.x;
    const curZ = camera.position.z;
    if (canStandAt(curX + moveX, curZ + moveZ)) {
      camera.position.x = curX + moveX;
      camera.position.z = curZ + moveZ;
    } else if (canStandAt(curX + moveX, curZ)) {
      camera.position.x = curX + moveX;
    } else if (canStandAt(curX, curZ + moveZ)) {
      camera.position.z = curZ + moveZ;
    }
    camera.position.y = 5.3;
  });

  return null;
};

function pointToSegDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-8) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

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

  const spawnRoom = activeTeleportRoom ?? analysis.rooms[0] ?? null;

  return (
    <div className="relative w-full h-full bg-[#0b0c0e] select-none">
      <Canvas
        shadows
        camera={{ position: [0, 34, 28], fov: walkthrough ? 64 : 42, near: 0.1, far: 300 }}
        onPointerMissed={() => {
          if (!walkthrough) onSelectFurniture(null);
        }}
      >
        <color attach="background" args={['#0b0c0e']} />

        {/* Instant Local Architectural Studio Lighting (zero remote HDR delay) */}
        <ambientLight intensity={0.72} color="#f5f3ee" />
        <hemisphereLight args={['#eef2f6', '#24272c', 0.65]} />
        <directionalLight
          position={[24, 42, 20]}
          intensity={1.45}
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

        {/* Crisp Architectural Drafting Grid */}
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

        {/* Extruded 3D Building (.glb) */}
        <LoadedArchitecturalGLB
          url={analysis.glb_url}
          wallOpacity={walkthrough ? 1.0 : wallOpacity}
        />

        {/* Door Swing Clearance Zones */}
        {showDoorZones &&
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

        {/* Floor Drag Plane */}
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

        {/* Minimal Floating Room Micro-Tags */}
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
          <FirstPersonController
            enabled={walkthrough}
            walls={analysis.walls}
            openings={analysis.openings}
            spawnRoom={spawnRoom}
          />
        )}

        <ContactShadows
          position={[0, -0.18, 0]}
          opacity={0.45}
          scale={80}
          blur={2.2}
          far={20}
        />
      </Canvas>

      {/* Bottom Viewport HUD */}
      {walkthrough ? (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-20">
          <div className="flex flex-wrap items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0f1114]/90 border border-[#262a32] backdrop-blur-md shadow-2xl">
            <span className="text-[11px] text-[#7d828d] px-1.5">Room</span>
            {analysis.rooms.map((r) => (
              <button
                key={r.id}
                onClick={() => onTeleportRoom(r)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  spawnRoom?.id === r.id
                    ? 'bg-[#f4f3ef] text-[#0b0c0e]'
                    : 'text-[#b5bac4] hover:bg-[#1d2026]'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
          <div className="px-3 py-1 rounded-full bg-[#0f1114]/80 border border-[#1f2228] text-[11px] text-[#8b909a]">
            <span className="text-[#f4f3ef] font-medium">WASD / Arrows</span> walk ·{' '}
            <span className="text-[#f4f3ef] font-medium">Drag</span> look ·{' '}
            <span className="text-[#f4f3ef] font-medium">Shift</span> sprint
          </div>
        </div>
      ) : (
        <>
          {/* Subtle Bottom-Left Legend */}
          <div className="absolute bottom-3.5 left-4 px-3 py-1.5 rounded-md bg-[#0f1114]/80 border border-[#1f2228] backdrop-blur-sm text-[11px] text-[#7d828d] pointer-events-none">
            Drag furniture to test fit · <span className="text-emerald-400">Fits</span> ·{' '}
            <span className="text-amber-400">&lt;24&quot;</span> ·{' '}
            <span className="text-rose-400">Blocked</span> ·{' '}
            <span className="text-[#c7cbd4]">R</span> rotate
          </div>

          {/* Floating Viewport Display Toggles (keeps TopBar clean) */}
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
