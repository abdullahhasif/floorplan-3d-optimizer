import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Grid, Html, OrbitControls } from '@react-three/drei';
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
              mat.roughness = 0.78;
              mat.metalness = 0.05;
              if (tag.includes('window_glass')) {
                mat.transparent = true;
                mat.opacity = 0.36;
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

    // Optional Q/E smooth turn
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
      // Allow passage through detected doorway openings!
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
    <div className="relative w-full h-full bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950 select-none">
      <Canvas
        shadows
        camera={{ position: [0, 34, 28], fov: walkthrough ? 65 : 45, near: 0.1, far: 300 }}
        onPointerMissed={() => {
          if (!walkthrough) onSelectFurniture(null);
        }}
      >
        <color attach="background" args={['#090d16']} />
        <ambientLight intensity={0.68} />
        <directionalLight
          position={[22, 38, 18]}
          intensity={1.35}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-35}
          shadow-camera-right={35}
          shadow-camera-top={35}
          shadow-camera-bottom={-35}
        />
        <hemisphereLight args={['#bae6fd', '#1e293b', 0.45]} />
        <Environment preset="city" />

        {/* Subtle Architectural Grid */}
        <Grid
          position={[0, -0.19, 0]}
          args={[120, 120]}
          cellSize={1}
          cellThickness={0.5}
          cellColor="#1e293b"
          sectionSize={5}
          sectionThickness={1}
          sectionColor="#334155"
          fadeDistance={95}
          infiniteGrid
        />

        {/* Extruded 3D Architectural Building (.glb) */}
        <LoadedArchitecturalGLB
          url={analysis.glb_url}
          wallOpacity={walkthrough ? 1.0 : wallOpacity}
        />

        {/* Door Swing Clearance Zones on Floor */}
        {showDoorZones &&
          doors.map((door) => {
            const radius = Math.max(door.width_ft * 0.88, 2.5);
            return (
              <mesh
                key={door.id}
                position={[door.center_ft.x, 0.095, door.center_ft.y]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <circleGeometry args={[radius, 28]} />
                <meshBasicMaterial color="#f59e0b" transparent opacity={0.16} />
              </mesh>
            );
          })}

        {/* Interactive 3D Furniture Items */}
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

        {/* Invisible Drag Capture Floor Plane */}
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

        {/* Floating 3D Room Name & Usable SqFt Badges */}
        {showRoomLabels &&
          !walkthrough &&
          analysis.rooms.map((room) => (
            <Html
              key={room.id}
              position={[room.centroid_ft.x, 0.8, room.centroid_ft.y]}
              center
              distanceFactor={38}
              zIndexRange={[10, 0]}
            >
              <div className="pointer-events-none px-2.5 py-1 rounded-lg bg-slate-900/85 border border-slate-700/80 backdrop-blur-sm text-center shadow-lg whitespace-nowrap">
                <div className="text-[11px] font-semibold text-white leading-tight">
                  {room.name}
                </div>
                <div className="text-[10px] text-indigo-300 font-medium">
                  {room.usable_sqft} usable sq ft
                </div>
              </div>
            </Html>
          ))}

        {/* Camera Controls: Orbit Dollhouse vs First-Person Walkthrough */}
        {!walkthrough ? (
          <OrbitControls
            makeDefault
            enabled={!dragState}
            maxPolarAngle={Math.PI * 0.48}
            minDistance={6}
            maxDistance={95}
            target={[0, 2, 0]}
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
          opacity={0.4}
          scale={80}
          blur={2}
          far={20}
        />
      </Canvas>

      {/* Walkthrough HUD & Room Teleport Bar */}
      {walkthrough ? (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-20">
          <div className="flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700/80 backdrop-blur-md shadow-xl">
            <span className="text-xs text-slate-400 mr-1">Jump to room:</span>
            {analysis.rooms.map((r) => (
              <button
                key={r.id}
                onClick={() => onTeleportRoom(r)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                  spawnRoom?.id === r.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
          <div className="px-3 py-1 rounded-full bg-slate-900/80 border border-slate-800 text-[11px] text-slate-300">
            <span className="font-semibold text-indigo-400">WASD / Arrows</span> to walk through doorways ·{' '}
            <span className="font-semibold text-indigo-400">Click + Drag</span> to look around ·{' '}
            <span className="font-semibold text-indigo-400">Shift</span> sprint
          </div>
        </div>
      ) : (
        <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400 pointer-events-none">
          Drag furniture in 3D to test fit · <span className="text-emerald-400">Green</span> = Clear ·{' '}
          <span className="text-amber-400">Amber</span> = &lt;24&quot; walkway ·{' '}
          <span className="text-rose-400">Red</span> = Wall / Door collision
        </div>
      )}
    </div>
  );
};
