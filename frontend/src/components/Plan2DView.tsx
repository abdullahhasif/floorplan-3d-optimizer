import React, { useRef, useState } from 'react';
import { Ruler, Check, RotateCcw } from 'lucide-react';
import { getFurnitureCorners } from '../collision';
import { FloorPlanAnalysis, PlacedFurnitureItem, Point2D } from '../types';

interface Plan2DViewProps {
  analysis: FloorPlanAnalysis;
  furniture: PlacedFurnitureItem[];
  selectedFurnitureId: string | null;
  isRescaling: boolean;
  onApplyCalibration: (newPixelsPerFoot: number) => void;
  onSelectFurniture: (id: string | null) => void;
}

export const Plan2DView: React.FC<Plan2DViewProps> = ({
  analysis,
  furniture,
  selectedFurnitureId,
  isRescaling,
  onApplyCalibration,
  onSelectFurniture,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [rulerMode, setRulerMode] = useState(false);
  const [rulerPts, setRulerPts] = useState<Point2D[]>([]);
  const [knownFeet, setKnownFeet] = useState<string>('3.0');

  const ftToPx = (ptFt: Point2D): Point2D => ({
    x: ptFt.x * analysis.pixels_per_foot + analysis.image_width_px * 0.5,
    y: ptFt.y * analysis.pixels_per_foot + analysis.image_height_px * 0.5,
  });

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!rulerMode || !svgRef.current) return;
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const local = pt.matrixTransform(ctm.inverse());
    const clicked: Point2D = { x: local.x, y: local.y };

    if (rulerPts.length === 0 || rulerPts.length >= 2) {
      setRulerPts([clicked]);
    } else {
      setRulerPts([rulerPts[0], clicked]);
    }
  };

  const pixelSpan =
    rulerPts.length === 2
      ? Math.hypot(rulerPts[1].x - rulerPts[0].x, rulerPts[1].y - rulerPts[0].y)
      : 0;

  const handleConfirmScale = () => {
    const ft = parseFloat(knownFeet);
    if (pixelSpan > 5 && ft > 0.2) {
      const newPpf = Number((pixelSpan / ft).toFixed(2));
      onApplyCalibration(newPpf);
      setRulerMode(false);
      setRulerPts([]);
    }
  };

  return (
    <div className="relative w-full h-full flex flex-col bg-slate-950 overflow-hidden">
      {/* Calibration Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-slate-200">2D Vector &amp; Scale Overlay</span>
          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
            Scale: {analysis.pixels_per_foot} px/ft ({analysis.footprint_width_ft}&apos; ×{' '}
            {analysis.footprint_depth_ft}&apos;)
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!rulerMode ? (
            <button
              onClick={() => {
                setRulerMode(true);
                setRulerPts([]);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 font-medium transition"
            >
              <Ruler className="w-3.5 h-3.5" />
              Calibrate Real-World Scale
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-slate-800/90 px-2.5 py-1 rounded-lg border border-indigo-500/50">
              <span className="text-indigo-300">
                {rulerPts.length < 2
                  ? `Click ${rulerPts.length === 0 ? 'start' : 'end'} point on plan (e.g., 3 ft doorway)`
                  : `${Math.round(pixelSpan)} px =`}
              </span>
              {rulerPts.length === 2 && (
                <>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={knownFeet}
                    onChange={(e) => setKnownFeet(e.target.value)}
                    className="w-16 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-white text-xs"
                  />
                  <span className="text-slate-400">ft</span>
                  <button
                    disabled={isRescaling}
                    onClick={handleConfirmScale}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                  >
                    <Check className="w-3 h-3" />
                    Apply
                  </button>
                </>
              )}
              <button
                onClick={() => {
                  setRulerMode(false);
                  setRulerPts([]);
                }}
                className="p-1 text-slate-400 hover:text-white"
                title="Cancel calibration"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div className="flex-1 flex items-center justify-center p-4 overflow-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${analysis.image_width_px} ${analysis.image_height_px}`}
          onClick={handleSvgClick}
          className={`max-w-full max-h-full rounded-xl shadow-2xl border border-slate-800 bg-white ${
            rulerMode ? 'cursor-crosshair' : 'cursor-default'
          }`}
        >
          {/* Original Rendered Floor Plan Image */}
          <image
            href={analysis.image_url}
            x={0}
            y={0}
            width={analysis.image_width_px}
            height={analysis.image_height_px}
            opacity={0.78}
          />

          {/* Detected Room Polygons */}
          {analysis.rooms.map((room) => {
            const ptsAttr = room.polygon_px.map((p) => `${p.x},${p.y}`).join(' ');
            return (
              <g key={room.id}>
                <polygon
                  points={ptsAttr}
                  fill={room.color_hex}
                  fillOpacity={0.24}
                  stroke={room.color_hex}
                  strokeWidth={2}
                />
                <rect
                  x={room.centroid_px.x - 58}
                  y={room.centroid_px.y - 18}
                  width={116}
                  height={36}
                  rx={6}
                  fill="#0f172a"
                  fillOpacity={0.82}
                />
                <text
                  x={room.centroid_px.x}
                  y={room.centroid_px.y - 3}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize={11}
                  fontWeight={600}
                >
                  {room.name}
                </text>
                <text
                  x={room.centroid_px.x}
                  y={room.centroid_px.y + 12}
                  textAnchor="middle"
                  fill="#a5b4fc"
                  fontSize={10}
                >
                  {room.usable_sqft} sq ft usable
                </text>
              </g>
            );
          })}

          {/* Detected Structural Wall Centerlines */}
          {analysis.walls.map((w) => (
            <line
              key={w.id}
              x1={w.start_px.x}
              y1={w.start_px.y}
              x2={w.end_px.x}
              y2={w.end_px.y}
              stroke="#1e293b"
              strokeWidth={Math.max(w.thickness_px * 0.6, 3)}
              strokeLinecap="round"
              opacity={0.65}
            />
          ))}

          {/* Detected Doors & Windows */}
          {analysis.openings.map((op) => (
            <g key={op.id}>
              <circle
                cx={op.center_px.x}
                cy={op.center_px.y}
                r={Math.max(op.width_px * 0.35, 6)}
                fill={op.kind === 'door' ? '#f59e0b' : '#38bdf8'}
                fillOpacity={0.35}
                stroke={op.kind === 'door' ? '#d97706' : '#0284c7'}
                strokeWidth={2}
              />
            </g>
          ))}

          {/* Placed Furniture 2D Footprints */}
          {furniture.map((item) => {
            const cornersPx = getFurnitureCorners(item).map(ftToPx);
            const pts = cornersPx.map((p) => `${p.x},${p.y}`).join(' ');
            const centerPx = ftToPx({ x: item.x_ft, y: item.z_ft });
            const stroke =
              item.status === 'collision'
                ? '#ef4444'
                : item.status === 'warning'
                ? '#f59e0b'
                : '#10b981';
            return (
              <g
                key={item.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectFurniture(item.id);
                }}
                className="cursor-pointer"
              >
                <polygon
                  points={pts}
                  fill={stroke}
                  fillOpacity={item.id === selectedFurnitureId ? 0.45 : 0.28}
                  stroke={stroke}
                  strokeWidth={item.id === selectedFurnitureId ? 3 : 1.8}
                />
                <text
                  x={centerPx.x}
                  y={centerPx.y + 3}
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize={9.5}
                  fontWeight={700}
                >
                  {item.name}
                </text>
              </g>
            );
          })}

          {/* Calibration Ruler Line */}
          {rulerPts.length >= 1 && (
            <circle cx={rulerPts[0].x} cy={rulerPts[0].y} r={6} fill="#6366f1" />
          )}
          {rulerPts.length === 2 && (
            <>
              <line
                x1={rulerPts[0].x}
                y1={rulerPts[0].y}
                x2={rulerPts[1].x}
                y2={rulerPts[1].y}
                stroke="#6366f1"
                strokeWidth={3}
                strokeDasharray="6 4"
              />
              <circle cx={rulerPts[1].x} cy={rulerPts[1].y} r={6} fill="#10b981" />
            </>
          )}
        </svg>
      </div>
    </div>
  );
};
