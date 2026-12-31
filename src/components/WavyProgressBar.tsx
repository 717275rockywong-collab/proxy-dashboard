import { useMemo } from 'react';

interface WavyProgressBarProps {
  percent: number; // 0 to 100
  activeColor?: string;
  trackColor?: string;
  ariaLabel?: string;
}

export function WavyProgressBar({
  percent,
  activeColor = '#3B82F6',
  trackColor = 'var(--wave-track)',
  ariaLabel = '上線閘門進度',
}: WavyProgressBarProps) {
  const safePercent = Number.isFinite(percent) ? percent : 0;
  const clamped = Math.max(0, Math.min(100, safePercent));
  const viewWidth = 260;
  const viewHeight = 14;
  const midY = viewHeight / 2;
  const amplitude = 3.2;
  const wavelength = 18;
  const splitX = (clamped / 100) * viewWidth;

  const wavePath = useMemo(() => {
    if (splitX <= 0) return '';
    const steps = Math.max(24, Math.ceil(splitX / 1.5));
    let d = '';
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * splitX;
      const y = midY + Math.sin((x / wavelength) * Math.PI * 2) * amplitude;
      d += i === 0 ? `M ${x.toFixed(2)} ${y.toFixed(2)}` : ` L ${x.toFixed(2)} ${y.toFixed(2)}`;
    }
    return d;
  }, [splitX, midY]);

  return (
    <div
      className="w-full"
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
    >
      <svg
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        preserveAspectRatio="none"
        className="h-[14px] w-full overflow-visible"
      >
        {/* Remaining straight track */}
        {clamped < 99.5 && (
          <line
            x1={Math.min(viewWidth, splitX + 4)}
            y1={midY}
            x2={viewWidth}
            y2={midY}
            stroke={trackColor}
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}
        {/* Active wavy progress line */}
        {wavePath && (
          <path
            d={wavePath}
            fill="none"
            stroke={activeColor}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              filter: 'drop-shadow(0 0 6px rgba(59,130,246,0.45))',
            }}
          />
        )}
      </svg>
    </div>
  );
}
