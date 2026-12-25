import { useMemo } from 'react';

interface SparklineChartProps {
  data: number[];
  strokeColor: string;
  gradientId: string;
  isPaused?: boolean;
  height?: number;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function SparklineChart({
  data,
  strokeColor,
  gradientId,
  isPaused = false,
  height = 54,
}: SparklineChartProps) {
  const width = 320;
  const paddingTop = 8;

  const { linePath, areaPath, hasCurve } = useMemo(() => {
    if (data.length === 0) {
      return { linePath: '', areaPath: '', hasCurve: false };
    }
    const rawMin = Math.min(...data);
    const rawMax = Math.max(...data);
    const span = Math.max(rawMax - rawMin, 0.04);
    const pad = span * 0.25;
    const minVal = Math.max(0, rawMin - pad);
    const maxVal = rawMax + pad;
    const range = Math.max(maxVal - minVal, 0.02);
    const safeData = data.length === 1 ? [data[0], data[0]] : data;
    const stepX = width / (safeData.length - 1);

    const points = safeData.map((val, idx) => {
      const normalized = (val - minVal) / range;
      const y = height - normalized * (height - paddingTop);
      return {
        x: idx * stepX,
        y: Math.max(paddingTop, Math.min(height - 2, y)),
      };
    });

    const line = buildSmoothPath(points);
    const area = `${line} L ${width} ${height} L 0 ${height} Z`;
    return { linePath: line, areaPath: area, hasCurve: true };
  }, [data, height]);

  if (!hasCurve) {
    return (
      <div
        className="flex w-full items-end px-4 pb-2 text-[11px] text-slate-400 dark:text-[#64748B]"
        style={{ height }}
      >
        <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-slate-300/60 to-transparent dark:via-white/15" />
      </div>
    );
  }

  return (
    <div className="w-full overflow-hidden leading-none" style={{ height }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className={`h-full w-full transition-opacity duration-300 ${
          isPaused ? 'opacity-45' : 'opacity-100'
        }`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.32" />
            <stop offset="65%" stopColor={strokeColor} stopOpacity="0.09" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
