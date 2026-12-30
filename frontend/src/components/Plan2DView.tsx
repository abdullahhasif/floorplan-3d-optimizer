import React, { useRef, useState } from 'react';
import { Check, RotateCcw, Ruler } from 'lucide-react';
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
    <div className="relative w-full h-full flex flex-col bg-[#0b0c0e] overflow-hidden">
      {/* Minimal Calibration Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-[#111317] border-b border-[#1f2228] text-[12px]">
        <div className="flex items-center gap-3">
          <span className="font-medium text-[#e8e7e3]">2D Vector Overlay</span>
          <span className="font-mono-num text-[11px] text-[#8b909a]">
            {analysis.pixels_per_foot} px/ft · {analysis.footprint_width_ft}&apos; ×{' '}
            {analysis.footprint_depth_ft}&apos;
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!rulerMode ? (
            <button
              onClick={() => {
                setRulerMode(true);
                setRulerPts([]);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1a1d24] hover:bg-[#232730] border border-[#2b303a] text-[#e8e7e3] text-[11px] font-medium transition-colors"
            >
              <Ruler className="w-3.5 h-3.5 text-[#d49a6a]" />
              Calibrate Scale
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-[#181b21] px-2.5 py-1 rounded-md border border-[#d49a6a]/50 text-[11px]">
              <span className="text-[#d49a6a]">
                {rulerPts.length < 2
                  ? `Click ${rulerPts.length === 0 ? 'start' : 'end'} of known span (e.g., 3 ft door)`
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
                    className="w-14 px-1.5 py-0.5 rounded bg-[#0b0c0e] border border-[#2c313b] text-[#f4f3ef] font-mono-num text-[11px]"
                  />
                  <span className="text-[#8b909a]">ft</span>
                  <button
                    disabled={isRescaling}
                    onClick={handleConfirmScale}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#f4f3ef] hover:bg-white text-[#0b0c0e] font-semibold"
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
                className="p-0.5 text-[#7d828d] hover:text-[#f4f3ef]"
                title="Cancel calibration"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="flex-1 flex items-center justify-center p-5 overflow-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${analysis.image_width_px} ${analysis.image_height_px}`}
          onClick={handleSvgClick}
          className={`max-w-full max-h-full rounded-lg shadow-2xl border border-[#23272f] bg-[#f8f7f4] ${
            rulerMode ? 'cursor-crosshair' : 'cursor-default'
          }`}
        >
          <image
            href={analysis.image_url}
            x={0}
            y={0}
            width={analysis.image_width_px}
            height={analysis.image_height_px}
            opacity={0.75}
          />

          {/* Room Polygons */}
          {analysis.rooms.map((room) => {
            const ptsAttr = room.polygon_px.map((p) => `${p.x},${p.y}`).join(' ');
            return (
              <g key={room.id}>
                <polygon
                  points={ptsAttr}
                  fill={room.color_hex}
                  fillOpacity={0.18}
                  stroke={room.color_hex}
                  strokeWidth={1.8}
                />
                <rect
                  x={room.centroid_px.x - 54}
                  y={room.centroid_px.y - 16}
                  width={108}
                  height={32}
                  rx={4}
                  fill="#0f1114"
                  fillOpacity={0.86}
                />
                <text
                  x={room.centroid_px.x}
                  y={room.centroid_px.y - 2}
                  textAnchor="middle"
                  fill="#f4f3ef"
                  fontSize={10.5}
                  fontWeight={600}
                >
                  {room.name}
                </text>
                <text
                  x={room.centroid_px.x}
                  y={room.centroid_px.y + 11}
                  textAnchor="middle"
                  fill="#d49a6a"
                  fontSize={9.5}
                >
                  {room.usable_sqft} ft²
                </text>
              </g>
            );
          })}

          {/* Wall Centerlines */}
          {analysis.walls.map((w) => (
            <line
              key={w.id}
              x1={w.start_px.x}
              y1={w.start_px.y}
              x2={w.end_px.x}
              y2={w.end_px.y}
              stroke="#14171c"
              strokeWidth={Math.max(w.thickness_px * 0.55, 2.5)}
              strokeLinecap="round"
              opacity={0.6}
            />
          ))}

          {/* Doors & Windows */}
          {analysis.openings.map((op) => (
            <circle
              key={op.id}
              cx={op.center_px.x}
              cy={op.center_px.y}
              r={Math.max(op.width_px * 0.32, 5.5)}
              fill={op.kind === 'door' ? '#d49a6a' : '#38bdf8'}
              fillOpacity={0.32}
              stroke={op.kind === 'door' ? '#b87b48' : '#0284c7'}
              strokeWidth={1.8}
            />
          ))}

          {/* Placed Furniture Footprints */}
          {furniture.map((item) => {
            const cornersPx = getFurnitureCorners(item).map(ftToPx);
            const pts = cornersPx.map((p) => `${p.x},${p.y}`).join(' ');
            const centerPx = ftToPx({ x: item.x_ft, y: item.z_ft });
            const stroke =
              item.status === 'collision'
                ? '#f43f5e'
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
                  fillOpacity={item.id === selectedFurnitureId ? 0.38 : 0.22}
                  stroke={stroke}
                  strokeWidth={item.id === selectedFurnitureId ? 2.5 : 1.5}
                />
                <text
                  x={centerPx.x}
                  y={centerPx.y + 3}
                  textAnchor="middle"
                  fill="#0b0c0e"
                  fontSize={9}
                  fontWeight={600}
                >
                  {item.name}
                </text>
              </g>
            );
          })}

          {/* Calibration Ruler */}
          {rulerPts.length >= 1 && (
            <circle cx={rulerPts[0].x} cy={rulerPts[0].y} r={5.5} fill="#d49a6a" />
          )}
          {rulerPts.length === 2 && (
            <>
              <line
                x1={rulerPts[0].x}
                y1={rulerPts[0].y}
                x2={rulerPts[1].x}
                y2={rulerPts[1].y}
                stroke="#d49a6a"
                strokeWidth={2.5}
                strokeDasharray="6 4"
              />
              <circle cx={rulerPts[1].x} cy={rulerPts[1].y} r={5.5} fill="#10b981" />
            </>
          )}
        </svg>
      </div>
    </div>
  );
};
