import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { pointInPolygon } from '../collision';
import { FloorPlanAnalysis, OpeningItem, RoomPolygon, WallSegment } from '../types';

export interface PlayerPose {
  x: number;
  z: number;
  yaw: number;
  currentRoom: RoomPolygon | null;
}

interface WalkthroughSystemProps {
  analysis: FloorPlanAnalysis;
  spawnRoom: RoomPolygon | null;
  spawnTrigger: number;
  eyeHeightFt: number;
  autoTour: boolean;
  onStopAutoTour: () => void;
  onPoseUpdate: (pose: PlayerPose) => void;
}

/**
 * Renders an architectural plaster ceiling + recessed warm ceiling downlights + soft exterior daylight
 * strictly while inside First-Person Walkthrough mode so looking up or through windows feels real.
 */
export const WalkthroughInteriorAtmosphere: React.FC<{ analysis: FloorPlanAnalysis }> = ({
  analysis,
}) => {
  const bounds = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const w of analysis.walls) {
      minX = Math.min(minX, w.start_ft.x, w.end_ft.x);
      maxX = Math.max(maxX, w.start_ft.x, w.end_ft.x);
      minZ = Math.min(minZ, w.start_ft.y, w.end_ft.y);
      maxZ = Math.max(maxZ, w.start_ft.y, w.end_ft.y);
    }
    if (!Number.isFinite(minX)) {
      return { cx: 0, cz: 0, w: 40, d: 40 };
    }
    return {
      cx: (minX + maxX) * 0.5,
      cz: (minZ + maxZ) * 0.5,
      w: maxX - minX + 1.0,
      d: maxZ - minZ + 1.0,
    };
  }, [analysis.walls]);

  const ceilY = analysis.ceiling_height_ft;

  return (
    <group>
      {/* Soft architectural daylight sky outside windows */}
      <color attach="background" args={['#cfe0ef']} />
      <fog attach="fog" args={['#dce8f2', 45, 130]} />

      {/* Exterior sunlit ground plane beyond windows */}
      <mesh position={[0, -0.22, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[240, 240]} />
        <meshStandardMaterial color="#8fa18a" roughness={0.95} />
      </mesh>

      {/* Matte Warm Plaster Interior Ceiling Slab */}
      <mesh position={[bounds.cx, ceilY + 0.04, bounds.cz]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[bounds.w, bounds.d]} />
        <meshStandardMaterial color="#f3f0ea" roughness={0.92} side={THREE.DoubleSide} />
      </mesh>

      {/* Recessed Architectural Ceiling Fixtures & Warm Downlights per Room */}
      {analysis.rooms.map((room) => (
        <group key={room.id} position={[room.centroid_ft.x, ceilY - 0.02, room.centroid_ft.y]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.42, 20]} />
            <meshBasicMaterial color="#fff8eb" />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
            <ringGeometry args={[0.42, 0.52, 20]} />
            <meshBasicMaterial color="#94a3b8" />
          </mesh>
          <pointLight
            position={[0, -0.8, 0]}
            intensity={12}
            distance={22}
            decay={1.8}
            color="#fff4e0"
          />
        </group>
      ))}
    </group>
  );
};

/**
 * Smooth Matterport-grade First-Person Controller:
 * - Click-anywhere-on-floor waypoint gliding with floor ring reticle
 * - Smooth damped WASD / Arrow movement with gentle natural head-bob
 * - Click-drag mouse look + scroll-wheel FOV zoom
 * - Smart auto-facing toward room interior / nearest doorway on room jump
 * - Optional 1-click Guided Auto-Tour gliding through every room
 */
export const EnhancedWalkthroughController: React.FC<WalkthroughSystemProps> = ({
  analysis,
  spawnRoom,
  spawnTrigger,
  eyeHeightFt,
  autoTour,
  onStopAutoTour,
  onPoseUpdate,
}) => {
  const { camera, gl } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const velocity = useRef(new THREE.Vector2(0, 0));
  const yawPitch = useRef({ yaw: 0, pitch: -0.04 });
  const targetYawPitch = useRef({ yaw: 0, pitch: -0.04 });
  const isLooking = useRef(false);
  const pointerDownPos = useRef({ x: 0, y: 0 });
  const lastMouse = useRef({ x: 0, y: 0 });
  const bobPhase = useRef(0);
  const glideTarget = useRef<THREE.Vector2 | null>(null);
  const tourIndex = useRef(0);
  const tourHoldTime = useRef(0);
  const lastReportRef = useRef(0);

  const [hoverPoint, setHoverPoint] = useState<[number, number] | null>(null);

  const doors = useMemo(
    () => analysis.openings.filter((o) => o.kind === 'door'),
    [analysis.openings]
  );

  // Pick smart initial yaw facing the nearest doorway or longest open axis
  const computeSmartYaw = (fromX: number, fromZ: number): number => {
    let bestDoor: OpeningItem | null = null;
    let bestDist = Infinity;
    for (const d of doors) {
      const dist = Math.hypot(d.center_ft.x - fromX, d.center_ft.y - fromZ);
      if (dist > 1.5 && dist < bestDist) {
        bestDist = dist;
        bestDoor = d;
      }
    }
    if (bestDoor) {
      return Math.atan2(-(bestDoor.center_ft.x - fromX), -(bestDoor.center_ft.y - fromZ));
    }
    return 0;
  };

  // Smoothly glide or spawn into selected room
  useEffect(() => {
    camera.rotation.order = 'YXZ';
    const targetRoom = spawnRoom ?? analysis.rooms[0];
    if (!targetRoom) return;
    const tx = targetRoom.centroid_ft.x;
    const tz = targetRoom.centroid_ft.y;
    const smartYaw = computeSmartYaw(tx, tz);

    if (spawnTrigger === 0) {
      // Initial entry into walkthrough mode
      camera.position.set(tx, eyeHeightFt, tz);
      yawPitch.current = { yaw: smartYaw, pitch: -0.04 };
      targetYawPitch.current = { yaw: smartYaw, pitch: -0.04 };
      camera.rotation.set(-0.04, smartYaw, 0, 'YXZ');
      glideTarget.current = null;
    } else {
      // Clicking a room pill smoothly glides to that room
      glideTarget.current = new THREE.Vector2(tx, tz);
      targetYawPitch.current = { yaw: smartYaw, pitch: -0.04 };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spawnRoom, spawnTrigger]);

  // Reset auto-tour index when toggled on
  useEffect(() => {
    if (autoTour && analysis.rooms.length > 0) {
      tourIndex.current = 0;
      tourHoldTime.current = 0;
      const first = analysis.rooms[0];
      glideTarget.current = new THREE.Vector2(first.centroid_ft.x, first.centroid_ft.y);
    }
  }, [autoTour, analysis.rooms]);

  // Keyboard, drag-look, and FOV scroll listeners
  useEffect(() => {
    const dom = gl.domElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        glideTarget.current = null;
        if (autoTour) onStopAutoTour();
      }
      keys.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    const onPointerDown = (e: PointerEvent) => {
      isLooking.current = true;
      pointerDownPos.current = { x: e.clientX, y: e.clientY };
      lastMouse.current = { x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isLooking.current) return;
      const dx = e.clientX - lastMouse.current.x;
      const dy = e.clientY - lastMouse.current.y;
      lastMouse.current = { x: e.clientX, y: e.clientY };
      if (Math.hypot(e.clientX - pointerDownPos.current.x, e.clientY - pointerDownPos.current.y) > 6) {
        if (autoTour) onStopAutoTour();
      }
      targetYawPitch.current.yaw -= dx * 0.0044;
      targetYawPitch.current.pitch = Math.max(
        -1.05,
        Math.min(1.05, targetYawPitch.current.pitch - dy * 0.0038)
      );
    };
    const onPointerUp = () => {
      isLooking.current = false;
    };
    const onWheel = (e: WheelEvent) => {
      if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const pcam = camera as THREE.PerspectiveCamera;
        pcam.fov = Math.max(42, Math.min(78, pcam.fov + e.deltaY * 0.03));
        pcam.updateProjectionMatrix();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      keys.current = {};
    };
  }, [camera, gl, autoTour, onStopAutoTour]);

  const canStandAt = (nx: number, nz: number, walls: WallSegment[]): boolean => {
    // Generous doorway pass-through tolerance so players never snag on frames
    for (const d of doors) {
      if (Math.hypot(nx - d.center_ft.x, nz - d.center_ft.y) <= Math.max(d.width_ft * 0.68, 1.8)) {
        return true;
      }
    }
    for (const w of walls) {
      const dist = pointToSegDist(nx, nz, w.start_ft.x, w.start_ft.y, w.end_ft.x, w.end_ft.y);
      if (dist < w.thickness_ft * 0.5 + 0.45) {
        return false;
      }
    }
    return true;
  };

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const k = keys.current;

    // Optional Q/E keyboard yaw turning
    if (k['KeyQ']) targetYawPitch.current.yaw += 1.9 * dt;
    if (k['KeyE']) targetYawPitch.current.yaw -= 1.9 * dt;

    // Guided Auto-Tour logic: smoothly glide room-to-room and gently pan around each room
    if (autoTour && analysis.rooms.length > 0) {
      const room = analysis.rooms[tourIndex.current % analysis.rooms.length];
      const rx = room.centroid_ft.x;
      const rz = room.centroid_ft.y;
      const distToRoom = Math.hypot(rx - camera.position.x, rz - camera.position.z);

      if (distToRoom > 0.6) {
        const dirX = rx - camera.position.x;
        const dirZ = rz - camera.position.z;
        const step = Math.min(distToRoom, 7.2 * dt);
        camera.position.x += (dirX / distToRoom) * step;
        camera.position.z += (dirZ / distToRoom) * step;
        const lookYaw = Math.atan2(-dirX, -dirZ);
        targetYawPitch.current.yaw = lerpAngle(targetYawPitch.current.yaw, lookYaw, 2.5 * dt);
        targetYawPitch.current.pitch = THREE.MathUtils.lerp(targetYawPitch.current.pitch, -0.05, 2 * dt);
      } else {
        // Slowly pan around the room for 3.2 seconds, then glide to the next room
        tourHoldTime.current += dt;
        targetYawPitch.current.yaw += 0.48 * dt;
        if (tourHoldTime.current > 3.2) {
          tourHoldTime.current = 0;
          tourIndex.current = (tourIndex.current + 1) % analysis.rooms.length;
        }
      }
    } else if (glideTarget.current) {
      // Matterport click-to-walk / room-jump smooth glide
      const gx = glideTarget.current.x;
      const gz = glideTarget.current.y;
      const dx = gx - camera.position.x;
      const dz = gz - camera.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25) {
        glideTarget.current = null;
      } else {
        const speed = Math.min(dist * 4.5, 13.5) * dt;
        camera.position.x += (dx / dist) * speed;
        camera.position.z += (dz / dist) * speed;
        bobPhase.current += dt * 7.5;
      }
    } else {
      // Smooth damped WASD / Arrow movement
      const forward = (k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0);
      const strafe = (k['KeyD'] || k['ArrowRight'] ? 1 : 0) - (k['KeyA'] || k['ArrowLeft'] ? 1 : 0);

      const maxSpeed = k['ShiftLeft'] || k['ShiftRight'] ? 14.5 : 8.5;
      const yaw = yawPitch.current.yaw;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      let desiredX = fx * forward + rx * strafe;
      let desiredZ = fz * forward + rz * strafe;
      const len = Math.hypot(desiredX, desiredZ);
      if (len > 0) {
        desiredX = (desiredX / len) * maxSpeed;
        desiredZ = (desiredZ / len) * maxSpeed;
      }

      // Smooth acceleration & friction damping
      const damping = 1 - Math.exp(-12 * dt);
      velocity.current.x = THREE.MathUtils.lerp(velocity.current.x, desiredX, damping);
      velocity.current.y = THREE.MathUtils.lerp(velocity.current.y, desiredZ, damping);

      const vx = velocity.current.x * dt;
      const vz = velocity.current.y * dt;
      const speedMag = velocity.current.length();

      if (speedMag > 0.05) {
        const curX = camera.position.x;
        const curZ = camera.position.z;
        if (canStandAt(curX + vx, curZ + vz, analysis.walls)) {
          camera.position.x = curX + vx;
          camera.position.z = curZ + vz;
        } else if (canStandAt(curX + vx, curZ, analysis.walls)) {
          camera.position.x = curX + vx;
        } else if (canStandAt(curX, curZ + vz, analysis.walls)) {
          camera.position.z = curZ + vz;
        }
        bobPhase.current += dt * (speedMag > 10 ? 11.5 : 8.0);
      }
    }

    // Smooth camera rotation damping
    const rotDamp = 1 - Math.exp(-16 * dt);
    yawPitch.current.yaw = lerpAngle(yawPitch.current.yaw, targetYawPitch.current.yaw, rotDamp);
    yawPitch.current.pitch = THREE.MathUtils.lerp(
      yawPitch.current.pitch,
      targetYawPitch.current.pitch,
      rotDamp
    );
    camera.rotation.set(yawPitch.current.pitch, yawPitch.current.yaw, 0, 'YXZ');

    // Smooth eye height transition + subtle walking head-bob
    const isMoving = velocity.current.length() > 0.4 || glideTarget.current !== null;
    const bobOffset = isMoving ? Math.sin(bobPhase.current) * 0.065 : 0;
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, eyeHeightFt + bobOffset, 10 * dt);

    // Throttle HUD pose & current-room updates to ~15fps to avoid unnecessary React renders
    const now = state.clock.elapsedTime;
    if (now - lastReportRef.current > 0.065) {
      lastReportRef.current = now;
      const pt = { x: camera.position.x, y: camera.position.z };
      const curRoom = analysis.rooms.find((r) => pointInPolygon(pt, r.polygon_ft)) ?? null;
      onPoseUpdate({
        x: camera.position.x,
        z: camera.position.z,
        yaw: yawPitch.current.yaw,
        currentRoom: curRoom,
      });
    }
  });

  // Floor click-to-walk (Matterport waypoint reticle)
  const handleFloorPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (isLooking.current) return;
    const pt = { x: e.point.x, y: e.point.z };
    const inRoom = analysis.rooms.some((r) => pointInPolygon(pt, r.polygon_ft));
    if (inRoom) {
      setHoverPoint([e.point.x, e.point.z]);
    } else {
      setHoverPoint(null);
    }
  };

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    // Ignore if user dragged mouse to look around
    const dragDist = Math.hypot(
      e.clientX - pointerDownPos.current.x,
      e.clientY - pointerDownPos.current.y
    );
    if (dragDist > 6) return;
    const pt = { x: e.point.x, y: e.point.z };
    if (analysis.rooms.some((r) => pointInPolygon(pt, r.polygon_ft))) {
      if (autoTour) onStopAutoTour();
      glideTarget.current = new THREE.Vector2(e.point.x, e.point.z);
    }
  };

  return (
    <>
      {/* Invisible floor hit plane for Matterport click-to-walk */}
      <mesh
        position={[0, 0.095, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={handleFloorPointerMove}
        onPointerOut={() => setHoverPoint(null)}
        onClick={handleFloorClick}
      >
        <planeGeometry args={[180, 180]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {/* Crisp Matterport-style Floor Waypoint Hover Ring */}
      {hoverPoint && !autoTour && (
        <group position={[hoverPoint[0], 0.11, hoverPoint[1]]} rotation={[-Math.PI / 2, 0, 0]}>
          <mesh>
            <ringGeometry args={[0.42, 0.56, 32]} />
            <meshBasicMaterial color="#f4f3ef" transparent opacity={0.85} />
          </mesh>
          <mesh>
            <circleGeometry args={[0.14, 20]} />
            <meshBasicMaterial color="#d49a6a" transparent opacity={0.95} />
          </mesh>
        </group>
      )}
    </>
  );
};

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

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
