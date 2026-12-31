import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from 'recharts';

export interface TrafficPoint {
  time: string;
  upload: number;
  download: number;
}

interface TrafficTrendChartProps {
  data: TrafficPoint[];
  isPaused: boolean;
  seriesALabel?: string;
  seriesBLabel?: string;
  unit?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    value?: number;
  }>;
  seriesALabel?: string;
  seriesBLabel?: string;
  unit?: string;
}

function CustomTooltip({
  active,
  payload,
  seriesALabel = '看漲 (UP)',
  seriesBLabel = '看跌 (DOWN)',
  unit = '%',
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const aVal = payload.find((p) => p.dataKey === 'upload')?.value;
  const bVal = payload.find((p) => p.dataKey === 'download')?.value;

  return (
    <div className="rounded-xl border border-slate-900/[0.09] bg-white/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md dark:border-white/[0.08] dark:bg-[#10131C]/95">
      <div className="flex flex-col gap-1.5 text-xs">
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-slate-500 dark:text-[#8B92A5]">
            <span className="h-2 w-2 rounded-full bg-[#2DD4BF]" />
            {seriesALabel}
          </span>
          <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
            {typeof aVal === 'number' ? `${aVal.toFixed(1)}${unit}` : '--'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-slate-500 dark:text-[#8B92A5]">
            <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
            {seriesBLabel}
          </span>
          <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
            {typeof bVal === 'number' ? `${bVal.toFixed(1)}${unit}` : '--'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TrafficTrendChart({
  data,
  isPaused,
  seriesALabel = '看漲 (UP)',
  seriesBLabel = '看跌 (DOWN)',
  unit = '%',
}: TrafficTrendChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex h-[160px] w-full flex-col items-center justify-center gap-1.5 px-6 text-center text-[12.5px] text-slate-400 dark:text-[#8B92A5] lg:h-[190px]">
        <span>暫無即時模型勝率採樣</span>
        <span className="text-[11.5px] opacity-80">
          連線 /paper.json 後會自動繪製真實採樣曲線（停用假數據）
        </span>
      </div>
    );
  }

  const plotData =
    data.length === 1
      ? [
          { ...data[0], time: '採樣中' },
          { ...data[0] },
        ]
      : data;

  return (
    <div
      className={`h-[160px] w-full transition-opacity duration-300 lg:h-[190px] ${
        isPaused ? 'opacity-50' : 'opacity-100'
      }`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={plotData}
          margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id="trendUploadGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2DD4BF" stopOpacity={0.28} />
              <stop offset="65%" stopColor="#2DD4BF" stopOpacity={0.07} />
              <stop offset="100%" stopColor="#2DD4BF" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="trendDownloadGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity={0.34} />
              <stop offset="65%" stopColor="#3B82F6" stopOpacity={0.08} />
              <stop offset="100%" stopColor="#3B82F6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={[0, 100]} />
          <Tooltip
            content={
              <CustomTooltip
                seriesALabel={seriesALabel}
                seriesBLabel={seriesBLabel}
                unit={unit}
              />
            }
            cursor={{
              stroke: 'var(--tooltip-cursor)',
              strokeWidth: 1,
              strokeDasharray: '4 4',
            }}
          />
          <Area
            type="monotone"
            dataKey="download"
            stroke="#3B82F6"
            strokeWidth={2.2}
            fill="url(#trendDownloadGrad)"
            isAnimationActive={false}
            activeDot={{
              r: 4,
              fill: '#3B82F6',
              stroke: 'var(--bg-card)',
              strokeWidth: 2,
            }}
          />
          <Area
            type="monotone"
            dataKey="upload"
            stroke="#2DD4BF"
            strokeWidth={2.2}
            fill="url(#trendUploadGrad)"
            isAnimationActive={false}
            activeDot={{
              r: 4,
              fill: '#2DD4BF',
              stroke: 'var(--bg-card)',
              strokeWidth: 2,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
