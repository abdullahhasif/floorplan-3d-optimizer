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
  const baseColor = meta?.color ?? '#cbd5e1';
  const accentColor = meta?.accentColor ?? '#475569';

  const statusColor =
    item.status === 'collision'
      ? '#ef4444'
      : item.status === 'warning'
      ? '#f59e0b'
      : '#10b981';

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
      {/* Status / Fit Clearance Floor Ring */}
      {(selected || item.status !== 'valid') && (
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w + 0.45, d + 0.45]} />
          <meshBasicMaterial
            color={statusColor}
            transparent
            opacity={item.status === 'collision' ? 0.48 : selected ? 0.34 : 0.28}
          />
        </mesh>
      )}

      {/* Procedural Architectural 3D Models */}
      {isBed ? (
        <group>
          {/* Wood bed frame */}
          <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.7, d]} />
            <meshStandardMaterial color="#78563c" roughness={0.7} />
          </mesh>
          {/* Headboard (-Z back edge) */}
          <mesh position={[0, h * 0.5, -d * 0.5 + 0.18]} castShadow receiveShadow>
            <boxGeometry args={[w, h, 0.35]} />
            <meshStandardMaterial color={accentColor} roughness={0.6} />
          </mesh>
          {/* Mattress */}
          <mesh position={[0, 1.05, 0.12]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.94, 0.65, d * 0.92]} />
            <meshStandardMaterial color={baseColor} roughness={0.85} />
          </mesh>
          {/* Duvet blanket */}
          <mesh position={[0, 1.12, d * 0.14]} castShadow>
            <boxGeometry args={[w * 0.96, 0.58, d * 0.6]} />
            <meshStandardMaterial
              color={item.status === 'collision' ? '#fca5a5' : '#6366f1'}
              roughness={0.8}
            />
          </mesh>
          {/* Pillows */}
          {w > 4.2 ? (
            <>
              <mesh position={[-w * 0.23, 1.48, -d * 0.3]} castShadow>
                <boxGeometry args={[w * 0.36, 0.28, 1.1]} />
                <meshStandardMaterial color="#ffffff" roughness={0.9} />
              </mesh>
              <mesh position={[w * 0.23, 1.48, -d * 0.3]} castShadow>
                <boxGeometry args={[w * 0.36, 0.28, 1.1]} />
                <meshStandardMaterial color="#ffffff" roughness={0.9} />
              </mesh>
            </>
          ) : (
            <mesh position={[0, 1.48, -d * 0.3]} castShadow>
              <boxGeometry args={[w * 0.65, 0.28, 1.1]} />
              <meshStandardMaterial color="#ffffff" roughness={0.9} />
            </mesh>
          )}
        </group>
      ) : isSofa ? (
        <group>
          {/* Main seat base */}
          <mesh
            position={[0, 0.7, item.catalog_id === 'l_sofa' ? -d * 0.2 : 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[w, 1.2, item.catalog_id === 'l_sofa' ? d * 0.58 : d]}
            />
            <meshStandardMaterial
              color={item.status === 'collision' ? '#ef4444' : baseColor}
              roughness={0.75}
            />
          </mesh>
          {/* Backrest */}
          <mesh position={[0, h * 0.52, -d * 0.5 + 0.35]} castShadow>
            <boxGeometry args={[w, h, 0.7]} />
            <meshStandardMaterial color={accentColor} roughness={0.7} />
          </mesh>
          {/* Chaise extension for L-Sectional */}
          {item.catalog_id === 'l_sofa' && (
            <mesh position={[w * 0.3, 0.7, d * 0.2]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.38, 1.2, d * 0.58]} />
              <meshStandardMaterial
                color={item.status === 'collision' ? '#ef4444' : baseColor}
                roughness={0.75}
              />
            </mesh>
          )}
        </group>
      ) : isDining ? (
        <group>
          {/* Tabletop */}
          <mesh position={[0, h - 0.12, 0]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.85, 0.18, d * 0.72]} />
            <meshStandardMaterial color={baseColor} roughness={0.55} />
          </mesh>
          {/* Pedestal legs */}
          {[-w * 0.32, w * 0.32].map((lx, i) => (
            <mesh key={i} position={[lx, (h - 0.2) * 0.5, 0]} castShadow>
              <boxGeometry args={[0.25, h - 0.2, d * 0.45]} />
              <meshStandardMaterial color={accentColor} roughness={0.6} />
            </mesh>
          ))}
          {/* Chairs tucked on both sides */}
          {[-w * 0.22, w * 0.22].map((cx, idx) => (
            <React.Fragment key={idx}>
              <mesh position={[cx, 0.85, -d * 0.38]} castShadow>
                <boxGeometry args={[1.35, 1.7, 1.2]} />
                <meshStandardMaterial color="#475569" roughness={0.8} />
              </mesh>
              <mesh position={[cx, 0.85, d * 0.38]} castShadow>
                <boxGeometry args={[1.35, 1.7, 1.2]} />
                <meshStandardMaterial color="#475569" roughness={0.8} />
              </mesh>
            </React.Fragment>
          ))}
        </group>
      ) : isDesk ? (
        <group>
          {/* Desktop */}
          <mesh position={[0, h - 0.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.14, d]} />
            <meshStandardMaterial color={baseColor} roughness={0.5} />
          </mesh>
          {/* Side legs */}
          <mesh position={[-w * 0.45, (h - 0.15) * 0.5, 0]} castShadow>
            <boxGeometry args={[0.16, h - 0.15, d * 0.88]} />
            <meshStandardMaterial color={accentColor} />
          </mesh>
          <mesh position={[w * 0.45, (h - 0.15) * 0.5, 0]} castShadow>
            <boxGeometry args={[0.16, h - 0.15, d * 0.88]} />
            <meshStandardMaterial color={accentColor} />
          </mesh>
          {/* Ultrawide Monitor */}
          <mesh position={[0, h + 0.65, -d * 0.28]} castShadow>
            <boxGeometry args={[w * 0.52, 1.05, 0.12]} />
            <meshStandardMaterial color="#0f172a" roughness={0.3} />
          </mesh>
        </group>
      ) : (
        /* Generic architectural cabinet / coffee table / TV console / wardrobe */
        <mesh position={[0, h * 0.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial
            color={item.status === 'collision' ? '#ef4444' : baseColor}
            roughness={0.6}
          />
        </mesh>
      )}
    </group>
  );
};
