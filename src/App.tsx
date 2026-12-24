import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  Cpu,
  Globe,
  Layers,
  MapPin,
  Monitor,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Route,
  Shield,
  Sun,
  Wifi,
} from 'lucide-react';
import { Sidebar, type NavTabId } from './components/Sidebar';
import { MobileTabBar } from './components/MobileTabBar';
import { ShadowPaperPanel } from './components/ShadowPaperPanel';
import { ToggleSwitch } from './components/ToggleSwitch';
import { SparklineChart } from './components/SparklineChart';
import { WavyProgressBar } from './components/WavyProgressBar';
import {
  TrafficTrendChart,
  type TrafficPoint,
} from './components/TrafficTrendChart';
import { GoogleIcon, ThreadsIcon } from './components/ServiceIcons';

type OutboundMode = 'rule' | 'global' | 'direct';
type ThemeMode = 'dark' | 'light';

const INITIAL_UPLOAD_SERIES = [
  16.2, 22.8, 19.4, 28.1, 24.5, 31.2, 26.8, 35.6, 30.2, 38.4, 34.1, 41.0,
  36.8, 44.7, 39.2, 42.5, 44.7,
];

const INITIAL_DOWNLOAD_SERIES = [
  24.5, 19.2, 31.8, 28.4, 47.6, 33.1, 22.9, 26.4, 19.8, 24.1, 21.5, 16.9,
  23.4, 19.1, 15.6, 20.3, 18.4,
];

function buildInitialTrend(): TrafficPoint[] {
  const points: TrafficPoint[] = [];
  for (let i = 0; i < 32; i++) {
    const u =
      18 +
      Math.sin(i * 0.42) * 9 +
      Math.cos(i * 0.19) * 6 +
      (i % 7 === 0 ? 11 : 0);
    const d =
      26 +
      Math.cos(i * 0.35) * 12 +
      Math.sin(i * 0.22) * 8 +
      (i % 9 === 0 ? 14 : 0);
    points.push({
      time: `${i}s`,
      upload: Number(Math.max(4, u).toFixed(1)),
      download: Number(Math.max(6, d).toFixed(1)),
    });
  }
  points[points.length - 1] = { time: 'now', upload: 44.7, download: 18.4 };
  return points;
}

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function formatBytesKB(kb: number): string {
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb.toFixed(1)} KB`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const MODE_LABELS: Record<OutboundMode, string> = {
  rule: '規則',
  global: '全域',
  direct: '直連',
};

const TAB_TITLES: Record<NavTabId, string> = {
  dashboard: '儀表板',
  proxies: '代理',
  config: '配置',
  connections: '影子交易 (/paper)',
  tools: '工具',
};

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('proxy-dashboard-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'dark';
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Core proxy state
  const [isRunning, setIsRunning] = useState(true);
  const [uptimeSeconds, setUptimeSeconds] = useState(12); // 00:00:12
  const [outboundMode, setOutboundMode] = useState<OutboundMode>('rule');
  const [systemProxy, setSystemProxy] = useState(false);
  const [virtualNic, setVirtualNic] = useState(true);
  const [lanProxy, setLanProxy] = useState(true);

  // Traffic metrics
  const [uploadRate, setUploadRate] = useState(44.7);
  const [uploadPeak, setUploadPeak] = useState(44.7);
  const [uploadTotalKB, setUploadTotalKB] = useState(292.1);
  const [uploadSeries, setUploadSeries] = useState<number[]>(INITIAL_UPLOAD_SERIES);

  const [downloadRate, setDownloadRate] = useState(18.4);
  const [downloadPeak, setDownloadPeak] = useState(47.6);
  const [downloadTotalKB, setDownloadTotalKB] = useState(164.4);
  const [downloadSeries, setDownloadSeries] = useState<number[]>(
    INITIAL_DOWNLOAD_SERIES
  );

  const [trendData, setTrendData] = useState<TrafficPoint[]>(buildInitialTrend);

  // KPI counters
  const [activeConnections, setActiveConnections] = useState(15);
  const [recentRequests, setRecentRequests] = useState(33);
  const [dnsQueries, setDnsQueries] = useState(9);

  // Service latencies & UI feedback
  const [googleLatency, setGoogleLatency] = useState(777);
  const [threadsLatency, setThreadsLatency] = useState(801);
  const [copiedIp, setCopiedIp] = useState(false);
  const [refreshingSub, setRefreshingSub] = useState(false);

  // Sync theme class, localStorage, and mobile theme-color meta
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('proxy-dashboard-theme', theme);
    } catch {
      // Ignore storage access errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        theme === 'dark' ? '#0B0D13' : '#F2F4F8'
      );
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Real-time simulation tick (every 1 second while running)
  useEffect(() => {
    if (!isRunning) return;

    const timer = window.setInterval(() => {
      setUptimeSeconds((prev) => prev + 1);

      setUploadRate((prev) => {
        const delta = (Math.random() - 0.48) * 14;
        const next = Number(clamp(prev + delta, 8.2, 68.5).toFixed(1));
        setUploadPeak((peak) => (next > peak ? next : peak));
        setUploadTotalKB((total) => Number((total + next * 0.65).toFixed(1)));
        setUploadSeries((series) => [...series.slice(1), next]);

        setDownloadRate((prevDown) => {
          const downDelta = (Math.random() - 0.47) * 16;
          const nextDown = Number(clamp(prevDown + downDelta, 6.4, 74.2).toFixed(1));
          setDownloadPeak((peak) => (nextDown > peak ? nextDown : peak));
          setDownloadTotalKB((total) =>
            Number((total + nextDown * 0.65).toFixed(1))
          );
          setDownloadSeries((series) => [...series.slice(1), nextDown]);
          setTrendData((trend) => [
            ...trend.slice(1),
            {
              time: new Date().toLocaleTimeString('zh-Hant', {
                hour12: false,
              }),
              upload: next,
              download: nextDown,
            },
          ]);
          return nextDown;
        });

        return next;
      });

      // Gentle occasional KPI updates
      if (Math.random() < 0.38) {
        setActiveConnections((c) => clamp(c + (Math.random() > 0.5 ? 1 : -1), 10, 28));
      }
      if (Math.random() < 0.45) {
        setRecentRequests((r) => clamp(r + Math.floor(Math.random() * 3) - 1, 20, 64));
      }
      if (Math.random() < 0.3) {
        setDnsQueries((d) => clamp(d + (Math.random() > 0.45 ? 1 : -1), 5, 22));
      }
      if (Math.random() < 0.25) {
        setGoogleLatency((l) => clamp(l + Math.floor((Math.random() - 0.5) * 28), 680, 860));
        setThreadsLatency((l) => clamp(l + Math.floor((Math.random() - 0.5) * 32), 710, 890));
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isRunning]);

  const handleCopyIp = async () => {
    const ip = '192.168.1.9';
    try {
      await navigator.clipboard.writeText(ip);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = ip;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedIp(true);
    window.setTimeout(() => setCopiedIp(false), 1800);
  };

  const handleRefreshSubscription = () => {
    if (refreshingSub) return;
    setRefreshingSub(true);
    window.setTimeout(() => setRefreshingSub(false), 750);
  };

  // Memory bar percentages
  const appMemory = 177.1;
  const coreMemory = 116.5;
  const totalMemory = appMemory + coreMemory; // 293.6 MB
  const appMemoryPercent = (appMemory / totalMemory) * 100;
  const coreMemoryPercent = (coreMemory / totalMemory) * 100;

  return (
    <div className="flex min-h-screen w-full bg-[var(--bg-canvas)] text-slate-900 transition-colors duration-200 dark:text-white">
      {/* Left Collapsible Navigation Sidebar (Desktop) */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile iOS 27 Liquid Glass Sticky Header */}
        <header
          className="ios-glass-header sticky top-0 z-30 flex items-center justify-between px-4 pb-3 lg:hidden"
          style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}
        >
          <h1 className="text-[24px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white">
            {TAB_TITLES[activeTab]}
          </h1>

          <div className="flex items-center gap-2">
            <button
              id="mobile-theme-toggle-btn"
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
              title={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-900/[0.08] bg-white/80 text-slate-600 shadow-sm transition-all active:scale-[0.92] dark:border-white/[0.1] dark:bg-white/[0.07] dark:text-[#E2E8F0]"
            >
              {theme === 'dark' ? (
                <Sun className="h-[15px] w-[15px] text-amber-400" strokeWidth={2} />
              ) : (
                <Moon className="h-[15px] w-[15px] text-slate-700" strokeWidth={2} />
              )}
            </button>

            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-medium transition-all duration-200 ${
                isRunning
                  ? 'bg-[#10B981]/[0.14] text-[#059669] ring-1 ring-[#10B981]/25 dark:bg-[#10B981]/[0.16] dark:text-[#34D399] dark:ring-[#10B981]/30'
                  : 'bg-[#F59E0B]/[0.14] text-[#D97706] ring-1 ring-[#F59E0B]/25 dark:bg-[#F59E0B]/[0.15] dark:text-[#FBBF24] dark:ring-[#F59E0B]/30'
              }`}
            >
              {isRunning ? (
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
              ) : (
                <Pause className="h-3.5 w-3.5" strokeWidth={2.3} />
              )}
              <span>{isRunning ? '已連線' : '已暫停'}</span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-3.5 pb-28 pt-4 sm:px-5 lg:px-8 lg:pb-8 lg:pt-6">
          {/* Desktop Top Header */}
          <header className="mb-6 hidden items-center justify-between lg:flex">
            <h1 className="text-[26px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
              {TAB_TITLES[activeTab]}
            </h1>

            <div className="flex items-center gap-2.5">
              {/* Theme Switcher Pill */}
              <button
                id="theme-toggle-btn"
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
                title={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
                className="inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-slate-900/[0.08] bg-white px-3 text-[12.5px] font-medium text-slate-600 shadow-sm transition-all hover:bg-slate-50 hover:text-slate-900 active:scale-[0.96] dark:border-white/[0.08] dark:bg-[#151822] dark:text-[#8B92A5] dark:shadow-none dark:hover:border-white/[0.14] dark:hover:text-white"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-amber-400" strokeWidth={2} />
                    <span>淺色</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5 text-slate-600" strokeWidth={2} />
                    <span>深色</span>
                  </>
                )}
              </button>

              <div
                id="connection-status-badge"
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all duration-200 ${
                  isRunning
                    ? 'bg-[#10B981]/[0.13] text-[#059669] ring-1 ring-[#10B981]/25 dark:bg-[#10B981]/[0.15] dark:text-[#10B981]'
                    : 'bg-[#F59E0B]/[0.13] text-[#D97706] ring-1 ring-[#F59E0B]/25 dark:bg-[#F59E0B]/[0.14] dark:text-[#F59E0B]'
                }`}
              >
                {isRunning ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                ) : (
                  <Pause className="h-3.5 w-3.5" strokeWidth={2.3} />
                )}
                <span>{isRunning ? '已連線' : '已暫停'}</span>
              </div>
            </div>
          </header>

          {activeTab === 'dashboard' ? (
            <div className="flex flex-col gap-3.5 lg:gap-4">
              {/* Row 1: Mobile = Core(2) + Upload(1)/Download(1) side-by-side; Desktop = 2 : 1 : 1 */}
              <section
                aria-label="核心狀態與即時速率"
                className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-4"
              >
                {/* Core Status Card (2 cols) */}
                <div className="bento-card relative col-span-2 flex min-h-[168px] items-center justify-between gap-4 overflow-hidden p-5 sm:min-h-[192px] sm:gap-6 sm:p-6">
                  {/* Subtle radial ambient glow behind play button */}
                  <div
                    className={`pointer-events-none absolute -right-12 top-1/2 h-52 w-52 -translate-y-1/2 rounded-full transition-opacity duration-500 ${
                      isRunning ? 'opacity-100' : 'opacity-20'
                    }`}
                    style={{
                      background:
                        'radial-gradient(circle, rgba(59,130,246,0.16) 0%, rgba(59,130,246,0) 70%)',
                    }}
                    aria-hidden="true"
                  />

                  <div className="relative z-10 flex h-full min-w-0 flex-col justify-between gap-5">
                    {/* Top row */}
                    <div className="flex items-center gap-2.5">
                      <Wifi
                        className="h-[16px] w-[16px] text-slate-400 dark:text-[#8B92A5]"
                        strokeWidth={1.9}
                      />
                      <span className="text-[13.5px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        狀態
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                          isRunning
                            ? 'bg-[#10B981]/[0.13] text-[#059669] dark:bg-[#10B981]/[0.15] dark:text-[#10B981]'
                            : 'bg-slate-900/[0.06] text-slate-500 dark:bg-white/[0.08] dark:text-[#8B92A5]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isRunning
                              ? 'status-dot-pulse bg-[#10B981]'
                              : 'bg-slate-400 dark:bg-[#8B92A5]'
                          }`}
                        />
                        {isRunning ? '運行中' : '已暫停'}
                      </span>
                    </div>

                    {/* Middle row: Node Info */}
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-900/[0.08] bg-slate-100 text-[13px] font-bold tracking-wide text-slate-700 dark:border-white/[0.08] dark:bg-[#222736] dark:text-[#E2E8F0]">
                        US
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-[22px] font-bold leading-tight tracking-[-0.02em] text-slate-900 dark:text-white">
                            US-West-01
                          </h2>
                          <span className="rounded-md border border-slate-900/[0.06] bg-slate-900/[0.04] px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.05] dark:text-[#8B92A5]">
                            機房
                          </span>
                          <span className="rounded-md border border-slate-900/[0.06] bg-slate-900/[0.04] px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.05] dark:text-[#8B92A5]">
                            品質 普通
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Bottom row: Metadata */}
                    <div className="flex flex-wrap items-center gap-x-9 gap-y-2 pt-0.5">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                          運行時長
                        </span>
                        <span
                          id="uptime-value"
                          className="tabular-nums text-[14px] font-semibold text-slate-900 dark:text-white"
                        >
                          {formatDuration(uptimeSeconds)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                          組織
                        </span>
                        <span className="text-[14px] font-semibold text-slate-900 dark:text-white">
                          Cluster Logic Inc
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Large Circular Power / Pause-Play Button */}
                  <button
                    id="power-toggle-btn"
                    type="button"
                    onClick={() => setIsRunning((r) => !r)}
                    aria-label={isRunning ? '暫停代理連線' : '啟動代理連線'}
                    className={`relative z-10 flex h-[66px] w-[66px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#3B82F6] text-white transition-all duration-200 hover:scale-[1.04] hover:bg-[#4F90F8] active:scale-[0.94] sm:h-[78px] sm:w-[78px] ${
                      isRunning ? 'power-glow-active' : 'power-glow-paused bg-[#2563EB]/80'
                    }`}
                  >
                    {isRunning ? (
                      <Pause className="h-7 w-7 fill-white sm:h-8 sm:w-8" strokeWidth={1.8} />
                    ) : (
                      <Play
                        className="ml-0.5 h-7 w-7 fill-white sm:ml-1 sm:h-8 sm:w-8"
                        strokeWidth={1.8}
                      />
                    )}
                  </button>
                </div>

                {/* Upload Speed Card (1 col — side by side on mobile) */}
                <div className="bento-card flex min-h-[156px] flex-col justify-between overflow-hidden pt-4 sm:min-h-[192px] sm:pt-5">
                  <div className="px-4 sm:px-5">
                    <div className="mb-2 flex items-center justify-between gap-1 text-[12px] sm:mb-3 sm:text-[13px]">
                      <span className="flex items-center gap-1 font-medium text-slate-500 dark:text-[#8B92A5] sm:gap-1.5">
                        <ArrowUp
                          className="h-3.5 w-3.5 text-[#14B8A6] dark:text-[#2DD4BF]"
                          strokeWidth={2.2}
                        />
                        上傳
                      </span>
                      <span className="tabular-nums hidden text-[12px] text-slate-500 dark:text-[#8B92A5] sm:inline">
                        峰值 {uploadPeak.toFixed(1)} KB/s
                      </span>
                      <span className="tabular-nums text-[10.5px] text-slate-500 dark:text-[#8B92A5] sm:hidden">
                        {uploadPeak.toFixed(1)}
                      </span>
                    </div>

                    <div className="tabular-nums text-[22px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[28px]">
                      {isRunning ? uploadRate.toFixed(1) : '0.0'}
                      <span className="ml-1 text-[11.5px] font-medium text-slate-500 dark:text-[#8B92A5] sm:ml-1.5 sm:text-[14px]">
                        KB/s
                      </span>
                    </div>
                    <div className="tabular-nums mt-0.5 text-[11px] text-slate-500 dark:text-[#8B92A5] sm:mt-1 sm:text-[12px]">
                      累計 {formatBytesKB(uploadTotalKB)}
                    </div>
                  </div>

                  <div className="mt-2">
                    <SparklineChart
                      data={uploadSeries}
                      strokeColor="#2DD4BF"
                      gradientId="sparkUploadGrad"
                      isPaused={!isRunning}
                      height={48}
                    />
                  </div>
                </div>

                {/* Download Speed Card (1 col — side by side on mobile) */}
                <div className="bento-card flex min-h-[156px] flex-col justify-between overflow-hidden pt-4 sm:min-h-[192px] sm:pt-5">
                  <div className="px-4 sm:px-5">
                    <div className="mb-2 flex items-center justify-between gap-1 text-[12px] sm:mb-3 sm:text-[13px]">
                      <span className="flex items-center gap-1 font-medium text-slate-500 dark:text-[#8B92A5] sm:gap-1.5">
                        <ArrowDown
                          className="h-3.5 w-3.5 text-[#3B82F6]"
                          strokeWidth={2.2}
                        />
                        下載
                      </span>
                      <span className="tabular-nums hidden text-[12px] text-slate-500 dark:text-[#8B92A5] sm:inline">
                        峰值 {downloadPeak.toFixed(1)} KB/s
                      </span>
                      <span className="tabular-nums text-[10.5px] text-slate-500 dark:text-[#8B92A5] sm:hidden">
                        {downloadPeak.toFixed(1)}
                      </span>
                    </div>

                    <div className="tabular-nums text-[22px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[28px]">
                      {isRunning ? downloadRate.toFixed(1) : '0.0'}
                      <span className="ml-1 text-[11.5px] font-medium text-slate-500 dark:text-[#8B92A5] sm:ml-1.5 sm:text-[14px]">
                        KB/s
                      </span>
                    </div>
                    <div className="tabular-nums mt-0.5 text-[11px] text-slate-500 dark:text-[#8B92A5] sm:mt-1 sm:text-[12px]">
                      累計 {formatBytesKB(downloadTotalKB)}
                    </div>
                  </div>

                  <div className="mt-2">
                    <SparklineChart
                      data={downloadSeries}
                      strokeColor="#3B82F6"
                      gradientId="sparkDownloadGrad"
                      isPaused={!isRunning}
                      height={48}
                    />
                  </div>
                </div>
              </section>

              {/* Row 2: Control Strip (Mobile = Outbound(2) + 2 Control Center tiles; Desktop = 2 : 1 : 1) */}
              <section
                aria-label="代理控制列"
                className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-4"
              >
                {/* Outbound Mode Card (2 cols) */}
                <div className="bento-card col-span-2 flex min-h-[68px] flex-col items-stretch justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex items-center gap-2.5 text-[14px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                    <Route
                      className="h-[18px] w-[18px] text-slate-400 dark:text-[#8B92A5]"
                      strokeWidth={1.85}
                    />
                    <span>出站模式</span>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="出站模式選擇"
                    className="flex w-full items-center rounded-full border border-slate-900/[0.06] bg-slate-900/[0.05] p-1 dark:border-white/[0.08] dark:bg-[#0B0D13]/80 sm:inline-flex sm:w-auto"
                  >
                    {(['rule', 'global', 'direct'] as OutboundMode[]).map(
                      (mode) => {
                        const active = outboundMode === mode;
                        return (
                          <button
                            key={mode}
                            id={`mode-${mode}`}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setOutboundMode(mode)}
                            className={`flex-1 cursor-pointer rounded-full px-4 py-1.5 text-[13px] font-medium transition-all duration-200 active:scale-[0.96] sm:flex-none ${
                              active
                                ? 'bg-[#3B82F6] text-white shadow-[0_2px_10px_rgba(59,130,246,0.38)]'
                                : 'text-slate-500 hover:text-slate-900 dark:text-[#8B92A5] dark:hover:text-white'
                            }`}
                          >
                            {MODE_LABELS[mode]}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* System Proxy Card (1 col — Control Center tile on mobile) */}
                <div className="bento-card flex min-h-[68px] flex-col items-start justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.07] dark:text-[#E5E7EB] sm:h-auto sm:w-auto sm:rounded-none sm:bg-transparent sm:text-slate-400 dark:sm:bg-transparent dark:sm:text-[#8B92A5]">
                      <Monitor
                        className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]"
                        strokeWidth={1.85}
                      />
                    </span>
                    <span className="hidden text-[14px] font-medium text-slate-700 dark:text-[#E5E7EB] sm:inline">
                      系統代理
                    </span>
                    <div className="sm:hidden">
                      <ToggleSwitch
                        checked={systemProxy}
                        onChange={setSystemProxy}
                        ariaLabel="切換系統代理"
                        size="sm"
                      />
                    </div>
                  </div>
                  <span className="text-[13.5px] font-medium text-slate-700 dark:text-[#E5E7EB] sm:hidden">
                    系統代理
                  </span>
                  <div className="hidden sm:block">
                    <ToggleSwitch
                      checked={systemProxy}
                      onChange={setSystemProxy}
                      ariaLabel="切換系統代理"
                    />
                  </div>
                </div>

                {/* Virtual NIC Card (1 col — Control Center tile on mobile) */}
                <div className="bento-card flex min-h-[68px] flex-col items-start justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3B82F6] text-white shadow-[0_0_14px_rgba(59,130,246,0.35)] sm:rounded-lg">
                      <Shield className="h-[16px] w-[16px]" strokeWidth={2} />
                    </span>
                    <span className="hidden text-[14px] font-medium text-slate-700 dark:text-[#E5E7EB] sm:inline">
                      虛擬網卡
                    </span>
                    <div className="sm:hidden">
                      <ToggleSwitch
                        checked={virtualNic}
                        onChange={setVirtualNic}
                        ariaLabel="切換虛擬網卡"
                        size="sm"
                      />
                    </div>
                  </div>
                  <span className="text-[13.5px] font-medium text-slate-700 dark:text-[#E5E7EB] sm:hidden">
                    虛擬網卡
                  </span>
                  <div className="hidden sm:block">
                    <ToggleSwitch
                      checked={virtualNic}
                      onChange={setVirtualNic}
                      ariaLabel="切換虛擬網卡"
                    />
                  </div>
                </div>
              </section>

              {/* Row 3: 4 Equal Columns */}
              <section
                aria-label="網路與訂閱詳細資訊"
                className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4"
              >
                {/* Internal IP Card */}
                <div className="bento-card flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        內網 IP
                      </span>
                      <button
                        id="copy-ip-btn"
                        type="button"
                        onClick={handleCopyIp}
                        aria-label="複製內網 IP"
                        className="relative inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[12px] text-slate-500 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 dark:text-[#8B92A5] dark:hover:bg-white/[0.06] dark:hover:text-white"
                      >
                        {copiedIp ? (
                          <span className="animate-fade-in-up inline-flex items-center gap-1 font-medium text-[#059669] dark:text-[#10B981]">
                            <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                            已複製
                          </span>
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.85} />
                        )}
                      </button>
                    </div>

                    <div className="tabular-nums text-[22px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                      192.168.1.9
                    </div>
                  </div>

                  {/* Nested LAN Proxy Subcard */}
                  <div className="bento-subcard flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                        區域網代理
                      </div>
                      <div className="tabular-nums text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                        連接埠 7890
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={lanProxy}
                      onChange={setLanProxy}
                      ariaLabel="切換區域網代理"
                      size="sm"
                    />
                  </div>
                </div>

                {/* Primary Subscription Card */}
                <div className="bento-card flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        主力訂閱
                      </span>
                      <div className="flex items-center gap-1 text-slate-400 dark:text-[#8B92A5]">
                        <button
                          id="refresh-sub-btn"
                          type="button"
                          onClick={handleRefreshSubscription}
                          aria-label="重新整理訂閱資訊"
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              refreshingSub ? 'animate-spin text-[#3B82F6]' : ''
                            }`}
                            strokeWidth={1.9}
                          />
                        </button>
                        <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
                      </div>
                    </div>
                    <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                      剩餘 70 天
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="tabular-nums text-[24px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                        36%
                      </span>
                      <span className="tabular-nums text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                        365.3 GB / 1 TB
                      </span>
                    </div>
                    <WavyProgressBar percent={36} />
                  </div>
                </div>

                {/* Service Status Card */}
                <div className="bento-card flex flex-col justify-between gap-3.5 p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      <MapPin className="h-3.5 w-3.5" strokeWidth={1.9} />
                      服務狀態
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-slate-400 dark:text-[#8B92A5]"
                      strokeWidth={1.8}
                    />
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div className="bento-subcard flex items-center justify-between px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <GoogleIcon className="h-[18px] w-[18px]" />
                        <span className="text-[13px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                          Google
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 tabular-nums text-[12.5px] font-medium text-slate-900 dark:text-white">
                        <span className="h-2 w-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.55)]" />
                        {googleLatency} ms
                      </span>
                    </div>

                    <div className="bento-subcard flex items-center justify-between px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <ThreadsIcon className="h-[18px] w-[18px] text-slate-700 dark:text-[#E5E7EB]" />
                        <span className="text-[13px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                          Threads
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 tabular-nums text-[12.5px] font-medium text-slate-900 dark:text-white">
                        <span className="h-2 w-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.55)]" />
                        {threadsLatency} ms
                      </span>
                    </div>
                  </div>
                </div>

                {/* Memory Info Card */}
                <div className="bento-card flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        <Cpu className="h-3.5 w-3.5" strokeWidth={1.9} />
                        記憶體資訊
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-slate-400 dark:text-[#8B92A5]"
                        strokeWidth={1.8}
                      />
                    </div>
                    <div className="tabular-nums text-[24px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                      {totalMemory.toFixed(1)}
                      <span className="ml-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        MB
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {/* Dual-color segmented progress bar */}
                    <div className="flex h-[6px] w-full overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.08]">
                      <div
                        className="h-full bg-[#3B82F6] transition-all duration-300"
                        style={{ width: `${appMemoryPercent}%` }}
                      />
                      <div
                        className="h-full bg-[#94A3B8] transition-all duration-300 dark:bg-[#64748B]"
                        style={{ width: `${coreMemoryPercent}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
                        應用 {appMemory.toFixed(1)} MB
                      </span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span className="h-2 w-2 rounded-full bg-[#94A3B8] dark:bg-[#64748B]" />
                        核心 {coreMemory.toFixed(1)} MB
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Row 4: 2 Equal Columns */}
              <section
                aria-label="連線統計與策略組"
                className="grid grid-cols-1 gap-3.5 lg:grid-cols-2 lg:gap-4"
              >
                {/* Connection Stats Card */}
                <div className="bento-card grid min-h-[112px] grid-cols-3 divide-x divide-slate-900/[0.07] px-2 py-5 dark:divide-white/[0.06]">
                  <div className="flex flex-col items-center justify-center gap-1">
                    <span className="tabular-nums text-[28px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white">
                      {activeConnections}
                    </span>
                    <span className="text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
                      即時連線
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center gap-1">
                    <span className="tabular-nums text-[28px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white">
                      {recentRequests}
                    </span>
                    <span className="text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
                      最近請求
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center gap-1">
                    <span className="tabular-nums text-[28px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white">
                      {dnsQueries}
                    </span>
                    <span className="text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
                      DNS 查詢
                    </span>
                  </div>
                </div>

                {/* Policy Group Card */}
                <div className="bento-card flex min-h-[112px] flex-col justify-between p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      <Layers className="h-3.5 w-3.5" strokeWidth={1.9} />
                      策略組
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-slate-400 dark:text-[#8B92A5]"
                      strokeWidth={1.8}
                    />
                  </div>

                  <div className="flex items-end justify-between">
                    <span className="tabular-nums text-[26px] font-bold leading-none tracking-[-0.02em] text-slate-900 dark:text-white">
                      2{' '}
                      <span className="text-[15px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        個
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-900/[0.08] bg-slate-100 text-[13px] font-semibold text-slate-700 dark:border-white/[0.08] dark:bg-[#222736] dark:text-[#E5E7EB]">
                        P
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-900/[0.08] bg-slate-100 text-[13px] font-semibold text-slate-700 dark:border-white/[0.08] dark:bg-[#222736] dark:text-[#E5E7EB]">
                        A
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Row 5: Full Width Live Traffic Trend Card */}
              <section aria-label="即時流量趨勢">
                <div className="bento-card flex flex-col gap-3 overflow-hidden pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-6">
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                      即時流量趨勢
                    </h2>

                    <div className="flex items-center gap-5 text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#2DD4BF] shadow-[0_0_8px_rgba(45,212,191,0.5)]" />
                        上傳
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6] shadow-[0_0_8px_rgba(59,130,246,0.5)]" />
                        下載
                      </span>
                    </div>
                  </div>

                  <TrafficTrendChart data={trendData} isPaused={!isRunning} />
                </div>
              </section>
            </div>
          ) : activeTab === 'connections' ? (
            <ShadowPaperPanel />
          ) : (
            /* Lightweight Placeholder Sub-Views for secondary tabs */
            <div className="bento-card flex min-h-[420px] flex-col items-center justify-center gap-4 p-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#3B82F6]/[0.12] text-[#3B82F6]">
                {activeTab === 'proxies' ? (
                  <Globe className="h-7 w-7" />
                ) : (
                  <Layers className="h-7 w-7" />
                )}
              </div>
              <div className="max-w-md space-y-1.5">
                <h2 className="text-[18px] font-semibold text-slate-900 dark:text-white">
                  {TAB_TITLES[activeTab]}頁面
                </h2>
                <p className="text-[13.5px] leading-relaxed text-slate-500 dark:text-[#8B92A5]">
                  此區塊為導覽預覽，目前核心即時監控面板已實作於「儀表板」與「即時連線（/paper）」分頁中。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="mt-2 cursor-pointer rounded-xl bg-[#3B82F6] px-5 py-2 text-[13.5px] font-medium text-white shadow-[0_0_20px_rgba(59,130,246,0.35)] transition-colors hover:bg-[#4F90F8]"
              >
                返回儀表板
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Mobile iOS 27 Floating Liquid Glass Tab Bar */}
      <MobileTabBar activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export default App;
