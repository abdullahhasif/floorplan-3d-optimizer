import React from 'react';
import { ThreeEvent } from '@react-three/fiber';
import { FURNITURE_CATALOG } from '../catalog';
import { PlacedFurnitureItem } from '../types';

interface Props {
  item: PlacedFurnitureItem;
  selected: boolean;
  interactive: boolean;
  onStartDrag: (id: string, offsetX: number, offsetZ: number) => void;
  onSelect: (id: string) => void;
}

export const FurnitureMesh3D: React.FC<Props> = ({
  item,
  selected,
  interactive,
  onStartDrag,
  onSelect,
}) => {
  const meta = FURNITURE_CATALOG.find((c) => c.id === item.catalog_id);
  const baseColor = meta?.color ?? '#d8d2c7';
  const accentColor = meta?.accentColor ?? '#5c4d42';

  const statusColor =
    item.status === 'collision'
      ? '#f43f5e'
      : item.status === 'warning'
      ? '#f59e0b'
      : '#34d399';

  const rotY = -(item.rotation_deg * Math.PI) / 180;
  const w = item.width_ft;
  const d = item.depth_ft;
  const h = item.height_ft;

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    onSelect(item.id);
    const offX = item.x_ft - e.point.x;
    const offZ = item.z_ft - e.point.z;
    onStartDrag(item.id, offX, offZ);
  };

  const isBed = item.catalog_id.includes('bed');
  const isSofa = item.catalog_id.includes('sofa');
  const isDining = item.catalog_id.includes('dining');
  const isDesk = item.catalog_id === 'wfh_desk';

  return (
    <group
      position={[item.x_ft, 0.09, item.z_ft]}
      rotation={[0, rotY, 0]}
      onPointerDown={handlePointerDown}
    >
      {/* Subtle Architectural Selection / Collision Footprint */}
      {(selected || item.status !== 'valid') && (
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w + 0.4, d + 0.4]} />
          <meshBasicMaterial
            color={statusColor}
            transparent
            opacity={item.status === 'collision' ? 0.42 : selected ? 0.28 : 0.24}
          />
        </mesh>
      )}

      {isBed ? (
        <group>
          <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.68, d]} />
            <meshStandardMaterial color="#6e5440" roughness={0.78} />
          </mesh>
          <mesh position={[0, h * 0.5, -d * 0.5 + 0.16]} castShadow receiveShadow>
            <boxGeometry args={[w, h, 0.32]} />
            <meshStandardMaterial color={accentColor} roughness={0.72} />
          </mesh>
          <mesh position={[0, 1.02, 0.1]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.94, 0.62, d * 0.92]} />
            <meshStandardMaterial color={baseColor} roughness={0.9} />
          </mesh>
          {/* Warm stone-linen throw duvet instead of neon purple */}
          <mesh position={[0, 1.08, d * 0.15]} castShadow>
            <boxGeometry args={[w * 0.96, 0.56, d * 0.58]} />
            <meshStandardMaterial
              color={item.status === 'collision' ? '#e17078' : '#b8a99a'}
              roughness={0.88}
            />
          </mesh>
          {w > 4.2 ? (
            <>
              <mesh position={[-w * 0.23, 1.44, -d * 0.3]} castShadow>
                <boxGeometry args={[w * 0.36, 0.26, 1.05]} />
                <meshStandardMaterial color="#f7f5f0" roughness={0.92} />
              </mesh>
              <mesh position={[w * 0.23, 1.44, -d * 0.3]} castShadow>
                <boxGeometry args={[w * 0.36, 0.26, 1.05]} />
                <meshStandardMaterial color="#f7f5f0" roughness={0.92} />
              </mesh>
            </>
          ) : (
            <mesh position={[0, 1.44, -d * 0.3]} castShadow>
              <boxGeometry args={[w * 0.64, 0.26, 1.05]} />
              <meshStandardMaterial color="#f7f5f0" roughness={0.92} />
            </mesh>
          )}
        </group>
      ) : isSofa ? (
        <group>
          <mesh
            position={[0, 0.68, item.catalog_id === 'l_sofa' ? -d * 0.2 : 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[w, 1.15, item.catalog_id === 'l_sofa' ? d * 0.58 : d]}
            />
            <meshStandardMaterial
              color={item.status === 'collision' ? '#e17078' : baseColor}
              roughness={0.85}
            />
          </mesh>
          <mesh position={[0, h * 0.52, -d * 0.5 + 0.34]} castShadow>
            <boxGeometry args={[w, h, 0.68]} />
            <meshStandardMaterial color={accentColor} roughness={0.82} />
          </mesh>
          {item.catalog_id === 'l_sofa' && (
            <mesh position={[w * 0.3, 0.68, d * 0.2]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.38, 1.15, d * 0.58]} />
              <meshStandardMaterial
                color={item.status === 'collision' ? '#e17078' : baseColor}
                roughness={0.85}
              />
            </mesh>
          )}
        </group>
      ) : isDining ? (
        <group>
          <mesh position={[0, h - 0.12, 0]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.85, 0.16, d * 0.72]} />
            <meshStandardMaterial color={baseColor} roughness={0.62} />
          </mesh>
          {[-w * 0.32, w * 0.32].map((lx, i) => (
            <mesh key={i} position={[lx, (h - 0.2) * 0.5, 0]} castShadow>
              <boxGeometry args={[0.22, h - 0.2, d * 0.44]} />
              <meshStandardMaterial color={accentColor} roughness={0.68} />
            </mesh>
          ))}
          {[-w * 0.22, w * 0.22].map((cx, idx) => (
            <React.Fragment key={idx}>
              <mesh position={[cx, 0.84, -d * 0.38]} castShadow>
                <boxGeometry args={[1.3, 1.65, 1.15]} />
                <meshStandardMaterial color="#3a3d42" roughness={0.82} />
              </mesh>
              <mesh position={[cx, 0.84, d * 0.38]} castShadow>
                <boxGeometry args={[1.3, 1.65, 1.15]} />
                <meshStandardMaterial color="#3a3d42" roughness={0.82} />
              </mesh>
            </React.Fragment>
          ))}
        </group>
      ) : isDesk ? (
        <group>
          <mesh position={[0, h - 0.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.14, d]} />
            <meshStandardMaterial color={baseColor} roughness={0.55} />
          </mesh>
          <mesh position={[-w * 0.45, (h - 0.15) * 0.5, 0]} castShadow>
            <boxGeometry args={[0.14, h - 0.15, d * 0.88]} />
            <meshStandardMaterial color={accentColor} />
          </mesh>
          <mesh position={[w * 0.45, (h - 0.15) * 0.5, 0]} castShadow>
            <boxGeometry args={[0.14, h - 0.15, d * 0.88]} />
            <meshStandardMaterial color={accentColor} />
          </mesh>
          <mesh position={[0, h + 0.62, -d * 0.28]} castShadow>
            <boxGeometry args={[w * 0.5, 1.0, 0.1]} />
            <meshStandardMaterial color="#181a1e" roughness={0.35} />
          </mesh>
        </group>
      ) : (
        <mesh position={[0, h * 0.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial
            color={item.status === 'collision' ? '#e17078' : baseColor}
            roughness={0.68}
          />
        </mesh>
      )}
    </group>
  );
};
