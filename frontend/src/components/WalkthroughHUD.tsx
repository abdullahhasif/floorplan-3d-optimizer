import React, { useMemo } from 'react';
import { Compass, Eye, Pause, Play, User } from 'lucide-react';
import { FloorPlanAnalysis, RoomPolygon } from '../types';
import { PlayerPose } from './WalkthroughSystem';

interface WalkthroughHUDProps {
  analysis: FloorPlanAnalysis;
  pose: PlayerPose;
  eyeHeightFt: number;
  autoTour: boolean;
  onToggleEyeHeight: () => void;
  onToggleAutoTour: () => void;
  onJumpToRoom: (room: RoomPolygon) => void;
}

export const WalkthroughHUD: React.FC<WalkthroughHUDProps> = ({
  analysis,
  pose,
  eyeHeightFt,
  autoTour,
  onToggleEyeHeight,
  onToggleAutoTour,
  onJumpToRoom,
}) => {
  // Compute tight viewBox in feet for the live 2D architectural minimap
  const mapBounds = useMemo(() => {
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
      return { minX: -20, minZ: -20, width: 40, height: 40 };
    }
    const pad = 2.5;
    return {
      minX: minX - pad,
      minZ: minZ - pad,
      width: maxX - minX + pad * 2,
      height: maxZ - minZ + pad * 2,
    };
  }, [analysis.walls]);

  // Camera forward vector in XZ is (-sin(yaw), -cos(yaw))
  const fwdX = -Math.sin(pose.yaw);
  const fwdZ = -Math.cos(pose.yaw);
  const coneLen = 6.5;
  const coneSpread = 0.52; // ~30 deg half-angle
  const leftAng = Math.atan2(fwdZ, fwdX) - coneSpread;
  const rightAng = Math.atan2(fwdZ, fwdX) + coneSpread;
  const conePts = `${pose.x},${pose.z} ${pose.x + Math.cos(leftAng) * coneLen},${
    pose.z + Math.sin(leftAng) * coneLen
  } ${pose.x + Math.cos(rightAng) * coneLen},${pose.z + Math.sin(rightAng) * coneLen}`;

  return (
    <>
      {/* Top-Left: Live Current Room Badge + Eye Height & Auto-Tour Controls */}
      <div className="absolute top-3.5 left-4 flex items-center gap-2 z-20">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0f1114]/88 border border-[#282c34] backdrop-blur-md shadow-xl">
          <Compass className="w-3.5 h-3.5 text-[#d49a6a]" />
          <div className="text-[12px] font-medium text-[#f4f3ef]">
            {pose.currentRoom ? pose.currentRoom.name : 'Interior Corridor'}
          </div>
          {pose.currentRoom && (
            <span className="font-mono-num text-[11px] text-[#d49a6a] pl-1 border-l border-[#2a2e36]">
              {pose.currentRoom.usable_sqft} ft²
            </span>
          )}
        </div>

        <button
          onClick={onToggleEyeHeight}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0f1114]/85 hover:bg-[#1a1d24] border border-[#282c34] backdrop-blur-md text-[11px] text-[#d1d5db] transition-colors"
          title="Toggle Standing (5.3 ft) vs Seated (3.8 ft) perspective"
        >
          {eyeHeightFt > 4.5 ? (
            <User className="w-3.5 h-3.5 text-[#9ea3ae]" />
          ) : (
            <Eye className="w-3.5 h-3.5 text-[#d49a6a]" />
          )}
          <span className="font-mono-num">{eyeHeightFt > 4.5 ? '5.3 ft' : '3.8 ft'}</span>
        </button>

        <button
          onClick={onToggleAutoTour}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border backdrop-blur-md text-[11px] font-medium transition-colors ${
            autoTour
              ? 'bg-[#f4f3ef] border-[#f4f3ef] text-[#0b0c0e]'
              : 'bg-[#0f1114]/85 hover:bg-[#1a1d24] border-[#282c34] text-[#f4f3ef]'
          }`}
        >
          {autoTour ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{autoTour ? 'Stop Tour' : 'Auto-Tour'}</span>
        </button>
      </div>

      {/* Top-Right: Interactive Live 2D Architectural Mini-Map with FOV Cone */}
      <div className="absolute top-3.5 right-4 z-20 w-[184px] rounded-lg bg-[#0f1114]/88 border border-[#282c34] backdrop-blur-md p-2 shadow-2xl">
        <div className="flex items-center justify-between px-1 mb-1">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8b909a]">
            Live Radar
          </span>
          <span className="text-[9px] text-[#6e737e]">Click room</span>
        </div>
        <svg
          viewBox={`${mapBounds.minX} ${mapBounds.minZ} ${mapBounds.width} ${mapBounds.height}`}
          className="w-full h-[128px] rounded bg-[#090a0c] border border-[#1d2026]"
        >
          {/* Clickable room footprints */}
          {analysis.rooms.map((room) => {
            const pts = room.polygon_ft.map((p) => `${p.x},${p.y}`).join(' ');
            const active = pose.currentRoom?.id === room.id;
            return (
              <polygon
                key={room.id}
                points={pts}
                fill={active ? '#d49a6a' : '#2a2e37'}
                fillOpacity={active ? 0.34 : 0.25}
                stroke={active ? '#d49a6a' : '#3a404c'}
                strokeWidth={0.25}
                onClick={() => onJumpToRoom(room)}
                className="cursor-pointer hover:fill-[#d49a6a]/40 transition-colors"
              />
            );
          })}

          {/* Structural walls */}
          {analysis.walls.map((w) => (
            <line
              key={w.id}
              x1={w.start_ft.x}
              y1={w.start_ft.y}
              x2={w.end_ft.x}
              y2={w.end_ft.y}
              stroke="#e5e7eb"
              strokeWidth={0.55}
              strokeLinecap="round"
            />
          ))}

          {/* Doorway markers */}
          {analysis.openings
            .filter((o) => o.kind === 'door')
            .map((d) => (
              <circle key={d.id} cx={d.center_ft.x} cy={d.center_ft.y} r={0.65} fill="#090a0c" />
            ))}

          {/* Live Player Vision Cone & Position Dot */}
          <polygon points={conePts} fill="#d49a6a" fillOpacity={0.32} />
          <circle cx={pose.x} cy={pose.z} r={0.95} fill="#f4f3ef" stroke="#0b0c0e" strokeWidth={0.35} />
        </svg>
      </div>

      {/* Bottom Center: Smooth Room-Jump Pills + Controls Legend */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-20 max-w-[92%]">
        <div className="flex flex-wrap items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#0f1114]/90 border border-[#282c34] backdrop-blur-md shadow-2xl">
          <span className="text-[10px] uppercase tracking-[0.06em] text-[#7d828d] px-1.5">
            Glide to
          </span>
          {analysis.rooms.map((r) => {
            const active = pose.currentRoom?.id === r.id;
            return (
              <button
                key={r.id}
                onClick={() => onJumpToRoom(r)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#f4f3ef] text-[#0b0c0e]'
                    : 'text-[#b5bac4] hover:bg-[#1d2026] hover:text-white'
                }`}
              >
                {r.name}
              </button>
            );
          })}
        </div>
        <div className="px-3 py-1 rounded-full bg-[#0f1114]/82 border border-[#23272f] text-[11px] text-[#9ea3ae] whitespace-nowrap">
          <span className="text-[#f4f3ef] font-medium">Click floor</span> glide ·{' '}
          <span className="text-[#f4f3ef] font-medium">WASD</span> walk ·{' '}
          <span className="text-[#f4f3ef] font-medium">Drag</span> look ·{' '}
          <span className="text-[#f4f3ef] font-medium">Scroll</span> zoom
        </div>
      </div>
    </>
  );
};
