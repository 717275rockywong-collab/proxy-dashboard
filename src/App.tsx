import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  Layers,
  Link2,
  Moon,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Route,
  Shield,
  SlidersHorizontal,
  Sun,
  Wallet,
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
import type { BucketState, PaperPayload } from './types/paper';

type ThemeMode = 'dark' | 'light';

const INITIAL_UP_SERIES = [
  0.81, 0.82, 0.81, 0.83, 0.84, 0.83, 0.85, 0.84, 0.86, 0.85, 0.87, 0.86,
  0.87, 0.88, 0.86, 0.87, 0.86,
];

const INITIAL_DOWN_SERIES = [
  0.20, 0.19, 0.20, 0.18, 0.17, 0.18, 0.16, 0.17, 0.15, 0.16, 0.14, 0.15,
  0.14, 0.13, 0.15, 0.14, 0.15,
];

function buildInitialProbTrend(): TrafficPoint[] {
  const points: TrafficPoint[] = [];
  for (let i = 0; i < 32; i++) {
    const up = 83 + Math.sin(i * 0.34) * 4.5 + Math.cos(i * 0.18) * 2.2;
    const down = 100 - up;
    points.push({
      time: `${i}s`,
      upload: Number(Math.max(55, Math.min(95, up)).toFixed(1)),
      download: Number(Math.max(5, Math.min(45, down)).toFixed(1)),
    });
  }
  points[points.length - 1] = { time: 'now', upload: 89.8, download: 10.2 };
  return points;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const BUCKET_STATE_LABELS: Record<BucketState, string> = {
  ALLOW: 'ALLOW 放行',
  THROTTLE: 'THROTTLE 降倉',
  SOFT_BAN: 'SOFT_BAN 軟封禁',
};

const TAB_TITLES: Record<NavTabId, string> = {
  dashboard: 'BTC 5m 影子交易',
  connections: '影子帳本 (/paper)',
  proxies: '狀態桶（方案 C 分類）',
  config: '方案 C 風控參數',
  tools: 'Platt 離線校準',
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

function getSavedApiBase(): string {
  try {
    const saved = window.localStorage.getItem('shadow_api_url');
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    // Ignore storage access errors
  }
  return (import.meta.env.VITE_SHADOW_API_URL || '').replace(/\/+$/, '');
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Engine preview & live sync states (always Plan C; no strategy-switching control)
  const [isRunning, setIsRunning] = useState(true);
  const [autoEval, setAutoEval] = useState(true);
  const [watchdogEnabled, setWatchdogEnabled] = useState(true);
  const [liveSync, setLiveSync] = useState(true);

  // Shared live /paper.json state across Overview, ShadowPaperPanel, and Buckets tab
  const [apiBase, setApiBase] = useState<string>(getSavedApiBase);
  const [liveData, setLiveData] = useState<PaperPayload | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiLoading, setApiLoading] = useState<boolean>(false);
  const [lastUpdatedTs, setLastUpdatedTs] = useState<number | null>(null);
  const requestIdRef = useRef(0);

  // Live or preview Polymarket BTC 5m display metrics
  const [windowRemaining, setWindowRemaining] = useState(48);
  const [strikeK, setStrikeK] = useState(96420.5);
  const [spotPrice, setSpotPrice] = useState(96518.2);
  const [upAsk, setUpAsk] = useState(0.86);
  const [downAsk, setDownAsk] = useState(0.15);
  const [upFairProb, setUpFairProb] = useState(90.4);
  const [upSeries, setUpSeries] = useState<number[]>(INITIAL_UP_SERIES);
  const [downSeries, setDownSeries] = useState<number[]>(INITIAL_DOWN_SERIES);
  const [trendData, setTrendData] = useState<TrafficPoint[]>(buildInitialProbTrend);

  // Exchange latency & UI feedback
  const [binanceMs, setBinanceMs] = useState(42);
  const [coinbaseMs, setCoinbaseMs] = useState(58);
  const [copiedApi, setCopiedApi] = useState(false);
  const [refreshingGate, setRefreshingGate] = useState(false);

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

  const fetchPaperSnapshot = useCallback(async (base: string) => {
    const cleaned = base.trim().replace(/\/+$/, '');
    if (!cleaned) {
      requestIdRef.current += 1;
      setLiveData(null);
      setApiError(null);
      setApiLoading(false);
      setLastUpdatedTs(null);
      return;
    }

    const reqId = ++requestIdRef.current;
    setApiLoading(true);
    try {
      const res = await fetch(`${cleaned}/paper.json`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json: PaperPayload = await res.json();
      if (reqId !== requestIdRef.current) return;

      setLiveData(json);
      setApiError(null);
      setLastUpdatedTs(Date.now());
      if (json.spot_mid && json.spot_mid > 0) setSpotPrice(json.spot_mid);
      if (json.active_window?.strike_k) setStrikeK(json.active_window.strike_k);
      if (typeof json.active_window?.time_remaining_s === 'number') {
        setWindowRemaining(json.active_window.time_remaining_s);
      }
      if (json.active_window?.up_best_ask) setUpAsk(json.active_window.up_best_ask);
      if (json.active_window?.down_best_ask) setDownAsk(json.active_window.down_best_ask);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setLiveData(null);
      setApiError(err instanceof Error ? err.message : '無法連線至影子後端');
    } finally {
      if (reqId === requestIdRef.current) {
        setApiLoading(false);
      }
    }
  }, []);

  const handleSaveApiBase = useCallback((url: string) => {
    const cleaned = url.trim().replace(/\/+$/, '');
    setApiBase(cleaned);
    try {
      window.localStorage.setItem('shadow_api_url', cleaned);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Poll shadow backend /paper.json when configured and liveSync enabled
  useEffect(() => {
    if (!apiBase || !liveSync) {
      requestIdRef.current += 1;
      setLiveData(null);
      setApiError(null);
      setApiLoading(false);
      return;
    }
    fetchPaperSnapshot(apiBase);
    const id = window.setInterval(() => {
      fetchPaperSnapshot(apiBase);
    }, 3000);
    return () => {
      window.clearInterval(id);
    };
  }, [apiBase, liveSync, fetchPaperSnapshot]);

  // Smooth 1-second preview tick (only affects curve/countdown when not live)
  useEffect(() => {
    if (!isRunning) return;

    const timer = window.setInterval(() => {
      setWindowRemaining((prev) => {
        if (liveData?.active_window?.time_remaining_s !== undefined) {
          return Math.max(0, prev - 1);
        }
        return prev <= 1 ? 89 : prev - 1;
      });

      if (!liveData) {
        setSpotPrice((p) => Number((p + (Math.random() - 0.49) * 24).toFixed(2)));
        setUpFairProb((prev) => {
          const next = Number(clamp(prev + (Math.random() - 0.48) * 1.9, 80.5, 95.8).toFixed(1));
          const nextUpAsk = Number(clamp(next / 100 - 0.038 + (Math.random() - 0.5) * 0.012, 0.80, 0.94).toFixed(2));
          const nextDownAsk = Number(clamp(1.01 - nextUpAsk, 0.07, 0.21).toFixed(2));
          setUpAsk(nextUpAsk);
          setDownAsk(nextDownAsk);
          setUpSeries((s) => [...s.slice(1), nextUpAsk]);
          setDownSeries((s) => [...s.slice(1), nextDownAsk]);
          setTrendData((t) => [
            ...t.slice(1),
            {
              time: new Date().toLocaleTimeString('zh-Hant', { hour12: false }),
              upload: next,
              download: Number((100 - next).toFixed(1)),
            },
          ]);
          return next;
        });
      }

      if (Math.random() < 0.35) {
        setBinanceMs((m) => clamp(m + Math.floor((Math.random() - 0.5) * 10), 28, 72));
        setCoinbaseMs((m) => clamp(m + Math.floor((Math.random() - 0.5) * 12), 38, 92));
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isRunning, liveData]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleCopyApi = async () => {
    if (!apiBase) return;
    try {
      await navigator.clipboard.writeText(apiBase);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = apiBase;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedApi(true);
    window.setTimeout(() => setCopiedApi(false), 1800);
  };

  const handleRefreshGate = () => {
    if (refreshingGate) return;
    setRefreshingGate(true);
    if (apiBase) {
      fetchPaperSnapshot(apiBase);
    }
    window.setTimeout(() => setRefreshingGate(false), 750);
  };

  // Derived Plan C metrics strictly from live /paper.json (no fabricated fallback numbers)
  const bankroll = liveData?.plan_c?.bankroll ?? null;
  const settledTrades = liveData?.plan_c?.settled_trades ?? null;
  const blockedSignals = liveData?.plan_c?.blocked_by_bandit ?? null;
  const dailyDrawdownPct = liveData?.watchdog
    ? liveData.watchdog.daily_drawdown_pct * 100
    : null;
  const gateProgressPct =
    settledTrades != null ? Math.min(100, Math.round((settledTrades / 50) * 100)) : 0;
  const feeUp = 0.05 * upAsk * (1 - upAsk);
  const upEvPct = (upFairProb / 100 - upAsk - feeUp - 0.004) * 100;
  const exposureUsd = bankroll != null ? Number((bankroll * 0.04).toFixed(2)) : null; // 4% hard Kelly cap
  const availableUsd =
    bankroll != null && exposureUsd != null ? Number((bankroll - exposureUsd).toFixed(2)) : null;
  const inEntryZone = windowRemaining >= 16 && windowRemaining <= 90;
  const liveBuckets = liveData?.buckets ?? null;
  const allowCount = liveBuckets
    ? liveBuckets.filter((b) => b.state === 'ALLOW').length
    : null;
  const throttleCount = liveBuckets
    ? liveBuckets.filter((b) => b.state === 'THROTTLE').length
    : null;
  const banCount = liveBuckets
    ? liveBuckets.filter((b) => b.state === 'SOFT_BAN').length
    : null;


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
          <h1 className="truncate text-[22px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white">
            {TAB_TITLES[activeTab]}
          </h1>

          <div className="flex shrink-0 items-center gap-2">
            <button
              id="mobile-theme-toggle-btn"
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-900/[0.08] bg-white/80 text-slate-600 shadow-sm transition-all active:scale-[0.92] dark:border-white/[0.1] dark:bg-white/[0.07] dark:text-[#E2E8F0]"
            >
              {theme === 'dark' ? (
                <Sun className="h-[15px] w-[15px] text-amber-400" strokeWidth={2} />
              ) : (
                <Moon className="h-[15px] w-[15px] text-slate-700" strokeWidth={2} />
              )}
            </button>

            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-all duration-200 ${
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
              <span>{isRunning ? '影子運行' : '已暫停'}</span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-3.5 pb-28 pt-4 sm:px-5 lg:px-8 lg:pb-8 lg:pt-6">
          {/* Desktop Top Header */}
          <header className="mb-6 hidden items-center justify-between lg:flex">
            <div className="flex items-baseline gap-3">
              <h1 className="text-[26px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                {TAB_TITLES[activeTab]}
              </h1>
              <span className="text-[12.5px] font-medium text-slate-500 dark:text-[#8B92A5]">
                {liveData
                  ? '目前運行：方案 C（主帳本）· /paper.json 即時連線'
                  : apiError
                    ? '目前運行：方案 C（主帳本）· 後端連線失敗'
                    : apiBase && !liveSync
                      ? '目前運行：方案 C（主帳本）· 已暫停同步'
                      : '目前運行：方案 C（主帳本）· 未連線後端（曲線為展示預覽）'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                id="theme-toggle-btn"
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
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
                <span>{isRunning ? '運行中：方案 C' : '已暫停'}</span>
              </div>
            </div>
          </header>

          {activeTab === 'dashboard' ? (
            <div className="flex flex-col gap-3.5 lg:gap-4">
              {/* Row 1: Core Strategy Status (2 cols) + UP (1) + DOWN (1) */}
              <section
                aria-label="核心策略狀態與漲跌報價"
                className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-4"
              >
                {/* Core Status Card */}
                <div className="bento-card relative col-span-2 flex min-h-[168px] items-center justify-between gap-4 overflow-hidden p-5 sm:min-h-[192px] sm:gap-6 sm:p-6">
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
                    <div className="flex flex-wrap items-center gap-2">
                      <Radio
                        className="h-[16px] w-[16px] text-[#3B82F6]"
                        strokeWidth={1.9}
                      />
                      <span className="text-[13px] font-semibold text-slate-700 dark:text-[#E5E7EB]">
                        目前運行：方案 C（主帳本）
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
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
                        {isRunning ? (inEntryZone ? '可評估窗口' : '觀望等待') : '已暫停'}
                      </span>
                    </div>

                    <div className="flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#3B82F6]/25 bg-[#3B82F6]/[0.12] text-[12px] font-bold tracking-wide text-[#2563EB] dark:border-[#3B82F6]/30 dark:bg-[#3B82F6]/[0.18] dark:text-[#60A5FA]">
                        5M
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-[20px] font-bold leading-tight tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[22px]">
                            BTC-UpDown-5m
                          </h2>
                          <span className="rounded-md border border-[#3B82F6]/25 bg-[#3B82F6]/[0.12] px-2 py-0.5 text-[11px] font-semibold text-[#2563EB] dark:border-[#3B82F6]/30 dark:bg-[#3B82F6]/[0.18] dark:text-[#60A5FA]">
                            方案 C 主帳本
                          </span>
                          <span className="rounded-md border border-slate-900/[0.06] bg-slate-900/[0.04] px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.05] dark:text-[#8B92A5]">
                            唯讀影子
                          </span>
                          <span className="rounded-md border border-slate-900/[0.06] bg-slate-900/[0.04] px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.05] dark:text-[#8B92A5]">
                            Late-Window
                          </span>
                        </div>
                        <p className="mt-1 text-[12px] text-slate-500 dark:text-[#8B92A5]">
                          單一影子引擎運行中：方案 C 為唯一主帳本，6 個狀態桶屬於方案 C 內部分類。
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-8 gap-y-2 pt-0.5">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                          窗口剩餘時間
                        </span>
                        <span
                          id="window-countdown"
                          className="tabular-nums text-[14px] font-semibold text-slate-900 dark:text-white"
                        >
                          {formatCountdown(windowRemaining)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                          開盤基準價 K
                        </span>
                        <span className="tabular-nums text-[14px] font-semibold text-slate-900 dark:text-white">
                          ${strikeK.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="hidden flex-col gap-0.5 sm:flex">
                        <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                          BTC 現貨 S_t
                        </span>
                        <span className="tabular-nums text-[14px] font-semibold text-[#14B8A6] dark:text-[#2DD4BF]">
                          ${spotPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Large Circular Local Display Pause-Play Button */}
                  <button
                    id="power-toggle-btn"
                    type="button"
                    onClick={() => setIsRunning((r) => !r)}
                    aria-label={isRunning ? '暫停本地畫面更新' : '恢復本地畫面更新'}
                    title={isRunning ? '暫停本地畫面更新（不影響後端）' : '恢復本地畫面更新'}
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

                {/* UP Contract Card */}
                <div className="bento-card flex min-h-[156px] flex-col justify-between overflow-hidden pt-4 sm:min-h-[192px] sm:pt-5">
                  <div className="px-4 sm:px-5">
                    <div className="mb-2 flex items-center justify-between gap-1 text-[12px] sm:mb-3 sm:text-[13px]">
                      <span className="flex items-center gap-1 font-medium text-slate-500 dark:text-[#8B92A5] sm:gap-1.5">
                        <ArrowUp
                          className="h-3.5 w-3.5 text-[#14B8A6] dark:text-[#2DD4BF]"
                          strokeWidth={2.2}
                        />
                        看漲 UP
                      </span>
                      <span className="tabular-nums text-[11px] text-slate-500 dark:text-[#8B92A5] sm:text-[12px]">
                        模型 {upFairProb.toFixed(1)}%
                      </span>
                    </div>

                    <div className="tabular-nums text-[24px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[28px]">
                      ${upAsk.toFixed(2)}
                      <span className="ml-1 text-[11.5px] font-medium text-slate-500 dark:text-[#8B92A5] sm:ml-1.5 sm:text-[13px]">
                        賣一
                      </span>
                    </div>
                    <div
                      className={`tabular-nums mt-0.5 text-[11.5px] font-medium sm:mt-1 sm:text-[12px] ${
                        upEvPct > 0
                          ? 'text-[#059669] dark:text-[#34D399]'
                          : 'text-slate-500 dark:text-[#8B92A5]'
                      }`}
                    >
                      預估 EV {upEvPct >= 0 ? '+' : ''}
                      {upEvPct.toFixed(2)}%
                    </div>
                  </div>

                  <div className="mt-2">
                    <SparklineChart
                      data={upSeries}
                      strokeColor="#2DD4BF"
                      gradientId="sparkUploadGrad"
                      isPaused={!isRunning}
                      height={48}
                    />
                  </div>
                </div>

                {/* DOWN Contract Card */}
                <div className="bento-card flex min-h-[156px] flex-col justify-between overflow-hidden pt-4 sm:min-h-[192px] sm:pt-5">
                  <div className="px-4 sm:px-5">
                    <div className="mb-2 flex items-center justify-between gap-1 text-[12px] sm:mb-3 sm:text-[13px]">
                      <span className="flex items-center gap-1 font-medium text-slate-500 dark:text-[#8B92A5] sm:gap-1.5">
                        <ArrowDown
                          className="h-3.5 w-3.5 text-[#3B82F6]"
                          strokeWidth={2.2}
                        />
                        看跌 DOWN
                      </span>
                      <span className="tabular-nums text-[11px] text-slate-500 dark:text-[#8B92A5] sm:text-[12px]">
                        模型 {(100 - upFairProb).toFixed(1)}%
                      </span>
                    </div>

                    <div className="tabular-nums text-[24px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[28px]">
                      ${downAsk.toFixed(2)}
                      <span className="ml-1 text-[11.5px] font-medium text-slate-500 dark:text-[#8B92A5] sm:ml-1.5 sm:text-[13px]">
                        賣一
                      </span>
                    </div>
                    <div className="tabular-nums mt-0.5 text-[11.5px] text-slate-500 dark:text-[#8B92A5] sm:mt-1 sm:text-[12px]">
                      盤口價差 ${(Math.max(0.01, upAsk + downAsk - 1)).toFixed(2)}
                    </div>
                  </div>

                  <div className="mt-2">
                    <SparklineChart
                      data={downSeries}
                      strokeColor="#3B82F6"
                      gradientId="sparkDownloadGrad"
                      isPaused={!isRunning}
                      height={48}
                    />
                  </div>
                </div>
              </section>

              {/* Row 2: Read-only Ledger Architecture Strip (2 : 1 : 1) */}
              <section
                aria-label="帳本架構與本機顯示控制"
                className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-4"
              >
                <div className="bento-card col-span-2 flex min-h-[68px] flex-col justify-center gap-2.5 px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[14px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                      <Route
                        className="h-[18px] w-[18px] text-[#3B82F6]"
                        strokeWidth={1.85}
                      />
                      <span>帳本架構（同一個影子引擎）</span>
                    </div>
                    <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                      唯讀說明 · 非切換按鈕
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#3B82F6] px-3 py-1 text-[12px] font-semibold text-white shadow-[0_2px_10px_rgba(59,130,246,0.35)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      方案 C · 主帳本（運行中）
                    </span>
                    <span className="inline-flex items-center rounded-full border border-slate-900/[0.08] bg-slate-900/[0.04] px-3 py-1 text-[12px] font-medium text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#CBD5E1]">
                      方案 B · 對照帳本（無軟封禁）
                    </span>
                    <span className="inline-flex items-center rounded-full border border-amber-500/20 bg-amber-500/[0.1] px-3 py-1 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                      純探針 · 僅訊號被攔截時記錄
                    </span>
                  </div>

                  <p className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                    三個帳本來自同一套後端引擎；方案 B 同純探針只作對照紀錄，唔會切換正在運行嘅策略。
                  </p>
                </div>

                <div className="bento-card flex min-h-[68px] flex-col items-start justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.07] dark:text-[#E5E7EB] sm:h-auto sm:w-auto sm:rounded-none sm:bg-transparent sm:text-slate-400 dark:sm:bg-transparent dark:sm:text-[#8B92A5]">
                      <SlidersHorizontal
                        className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]"
                        strokeWidth={1.85}
                      />
                    </span>
                    <span className="hidden text-[14px] font-medium text-slate-700 dark:text-[#E5E7EB] sm:inline">
                      自動評估
                    </span>
                    <div className="sm:hidden">
                      <ToggleSwitch
                        checked={autoEval}
                        onChange={setAutoEval}
                        ariaLabel="切換自動評估"
                        size="sm"
                      />
                    </div>
                  </div>
                  <span className="text-[13.5px] font-medium text-slate-700 dark:text-[#E5E7EB] sm:hidden">
                    自動評估
                  </span>
                  <div className="hidden sm:block">
                    <ToggleSwitch
                      checked={autoEval}
                      onChange={setAutoEval}
                      ariaLabel="切換自動評估"
                    />
                  </div>
                </div>

                <div className="bento-card flex min-h-[68px] flex-col items-start justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3B82F6] text-white shadow-[0_0_14px_rgba(59,130,246,0.35)] sm:rounded-lg">
                      <Shield className="h-[16px] w-[16px]" strokeWidth={2} />
                    </span>
                    <span className="hidden text-[14px] font-medium text-slate-700 dark:text-[#E5E7EB] sm:inline">
                      硬熔斷保護
                    </span>
                    <div className="sm:hidden">
                      <ToggleSwitch
                        checked={watchdogEnabled}
                        onChange={setWatchdogEnabled}
                        ariaLabel="切換硬熔斷保護"
                        size="sm"
                      />
                    </div>
                  </div>
                  <span className="text-[13.5px] font-medium text-slate-700 dark:text-[#E5E7EB] sm:hidden">
                    硬熔斷保護
                  </span>
                  <div className="hidden sm:block">
                    <ToggleSwitch
                      checked={watchdogEnabled}
                      onChange={setWatchdogEnabled}
                      ariaLabel="切換硬熔斷保護"
                    />
                  </div>
                </div>
              </section>

              {/* Row 3: 4 Equal Columns */}
              <section
                aria-label="引擎連線與風控詳情"
                className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4"
              >
                {/* Shadow Backend Card */}
                <div className="bento-card flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        影子後端連線
                      </span>
                      <button
                        id="copy-api-btn"
                        type="button"
                        onClick={handleCopyApi}
                        disabled={!apiBase}
                        title={apiBase ? '複製後端 API 網址' : '尚未設定後端網址'}
                        aria-label="複製後端 API 網址"
                        className="relative inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[12px] text-slate-500 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#8B92A5] dark:hover:bg-white/[0.06] dark:hover:text-white"
                      >
                        {copiedApi ? (
                          <span className="animate-fade-in-up inline-flex items-center gap-1 font-medium text-[#059669] dark:text-[#10B981]">
                            <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                            已複製
                          </span>
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.85} />
                        )}
                      </button>
                    </div>

                    <div className="truncate text-[20px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                      {liveData
                        ? '即時同步中'
                        : apiError
                          ? '連線失敗'
                          : !liveSync
                            ? '同步已暫停'
                            : apiBase
                              ? '等待連線'
                              : '未設定網址'}
                    </div>
                  </div>

                  <div className="bento-subcard flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                        SHADOW_READ_ONLY
                      </div>
                      <div className="tabular-nums text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                        自動同步 /paper.json
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={liveSync}
                      onChange={setLiveSync}
                      ariaLabel="切換自動同步"
                      size="sm"
                    />
                  </div>
                </div>

                {/* Launch Gate Progress Card (Wavy SVG Bar) */}
                <button
                  type="button"
                  onClick={() => setActiveTab('connections')}
                  className="bento-card flex cursor-pointer flex-col justify-between gap-4 p-5 text-left"
                >
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        上線閘門進度
                      </span>
                      <div className="flex items-center gap-1 text-slate-400 dark:text-[#8B92A5]">
                        <span
                          role="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRefreshGate();
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              refreshingGate ? 'animate-spin text-[#3B82F6]' : ''
                            }`}
                            strokeWidth={1.9}
                          />
                        </span>
                        <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
                      </div>
                    </div>
                    <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                      目標 ≥ 50 筆影子成交
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="tabular-nums text-[24px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                        {settledTrades != null ? `${gateProgressPct}%` : '--'}
                      </span>
                      <span className="tabular-nums text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                        {settledTrades != null ? `${settledTrades} / 50 筆` : '待連線 /paper.json'}
                      </span>
                    </div>
                    <WavyProgressBar percent={gateProgressPct} />
                  </div>
                </button>

                {/* Market Feeds Card */}
                <div className="bento-card flex flex-col justify-between gap-3.5 p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      <Activity className="h-3.5 w-3.5" strokeWidth={1.9} />
                      行情源延遲
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-slate-400 dark:text-[#8B92A5]"
                      strokeWidth={1.8}
                    />
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div className="bento-subcard flex items-center justify-between px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-amber-400/20 text-[10px] font-bold text-amber-500">
                          B
                        </span>
                        <span className="text-[13px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                          Binance
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 tabular-nums text-[12.5px] font-medium text-slate-900 dark:text-white">
                        <span className="h-2 w-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.55)]" />
                        {liveData?.feed_health?.binance_age_ms !== undefined && liveData.feed_health.binance_age_ms >= 0
                          ? liveData.feed_health.binance_age_ms
                          : binanceMs}{' '}
                        ms
                      </span>
                    </div>

                    <div className="bento-subcard flex items-center justify-between px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-500/20 text-[10px] font-bold text-blue-500">
                          C
                        </span>
                        <span className="text-[13px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                          Coinbase
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 tabular-nums text-[12.5px] font-medium text-slate-900 dark:text-white">
                        <span className="h-2 w-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.55)]" />
                        {liveData?.feed_health?.coinbase_age_ms !== undefined && liveData.feed_health.coinbase_age_ms >= 0
                          ? liveData.feed_health.coinbase_age_ms
                          : coinbaseMs}{' '}
                        ms
                      </span>
                    </div>
                  </div>
                </div>

                {/* Shadow Bankroll & Kelly Exposure Card */}
                <div className="bento-card flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        <Wallet className="h-3.5 w-3.5" strokeWidth={1.9} />
                        影子帳戶本金（方案 C）
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-slate-400 dark:text-[#8B92A5]"
                        strokeWidth={1.8}
                      />
                    </div>
                    <div className="tabular-nums text-[24px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                      {bankroll != null ? `$${bankroll.toFixed(2)}` : '--'}
                      <span className="ml-1.5 text-[12.5px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        {bankroll != null ? 'USD' : '待連線'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div className="flex h-[6px] w-full overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.08]">
                      <div
                        className="h-full bg-[#3B82F6] transition-all duration-300"
                        style={{ width: bankroll != null ? '96%' : '0%' }}
                      />
                      <div
                        className="h-full bg-[#94A3B8] transition-all duration-300 dark:bg-[#64748B]"
                        style={{ width: bankroll != null ? '4%' : '0%' }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
                        可用 {availableUsd != null ? `$${availableUsd.toFixed(2)}` : '--'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span className="h-2 w-2 rounded-full bg-[#94A3B8] dark:bg-[#64748B]" />
                        單場上限 {exposureUsd != null ? `$${exposureUsd.toFixed(2)}` : '--'}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Row 4: 2 Equal Columns */}
              <section
                aria-label="方案 C 績效與狀態桶"
                className="grid grid-cols-1 gap-3.5 lg:grid-cols-2 lg:gap-4"
              >
                <div className="bento-card grid min-h-[112px] grid-cols-3 divide-x divide-slate-900/[0.07] px-2 py-5 dark:divide-white/[0.06]">
                  <div className="flex flex-col items-center justify-center gap-1">
                    <span className="tabular-nums text-[28px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white">
                      {settledTrades ?? '--'}
                    </span>
                    <span className="text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
                      方案 C 成交
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center gap-1">
                    <span className="tabular-nums text-[28px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white">
                      {blockedSignals ?? '--'}
                    </span>
                    <span className="text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
                      攔截毒流
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center gap-1">
                    <span className="tabular-nums text-[28px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white">
                      {dailyDrawdownPct != null ? `${dailyDrawdownPct.toFixed(1)}%` : '--'}
                    </span>
                    <span className="text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
                      當日回撤
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('proxies')}
                  className="bento-card flex min-h-[112px] cursor-pointer flex-col justify-between p-5 text-left"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      <Layers className="h-3.5 w-3.5" strokeWidth={1.9} />
                      方案 C 狀態桶（6 個分類）
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-slate-400 dark:text-[#8B92A5]"
                      strokeWidth={1.8}
                    />
                  </div>

                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <span className="tabular-nums text-[26px] font-bold leading-none tracking-[-0.02em] text-slate-900 dark:text-white">
                      {liveBuckets ? liveBuckets.length : '--'}{' '}
                      <span className="text-[15px] font-medium text-slate-500 dark:text-[#8B92A5]">
                        桶
                      </span>
                    </span>
                    {liveBuckets ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#10B981]/25 bg-[#10B981]/[0.12] px-2.5 text-[12px] font-semibold text-[#059669] dark:text-[#34D399]">
                          放行 {allowCount}
                        </span>
                        <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-500/25 bg-amber-500/[0.12] px-2.5 text-[12px] font-semibold text-amber-600 dark:text-amber-400">
                          降倉 {throttleCount}
                        </span>
                        <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/[0.12] px-2.5 text-[12px] font-semibold text-rose-500 dark:text-rose-400">
                          封禁 {banCount}
                        </span>
                      </div>
                    ) : (
                      <span className="inline-flex h-8 items-center rounded-lg border border-slate-900/[0.08] bg-slate-900/[0.04] px-2.5 text-[12px] font-medium text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#8B92A5]">
                        {apiError ? '連線失敗' : '待連線 /paper.json'}
                      </span>
                    )}
                  </div>
                </button>
              </section>

              {/* Row 5: Full Width Probability Trend Chart */}
              <section aria-label="即時勝率趨勢">
                <div className="bento-card flex flex-col gap-3 overflow-hidden pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-6">
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                      BTC 5m 模型公允勝率趨勢（Student-t）
                    </h2>

                    <div className="flex items-center gap-5 text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#2DD4BF] shadow-[0_0_8px_rgba(45,212,191,0.5)]" />
                        看漲 (UP)
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6] shadow-[0_0_8px_rgba(59,130,246,0.5)]" />
                        看跌 (DOWN)
                      </span>
                    </div>
                  </div>

                  <TrafficTrendChart
                    data={trendData}
                    isPaused={!isRunning}
                    seriesALabel="看漲 (UP)"
                    seriesBLabel="看跌 (DOWN)"
                    unit="%"
                  />
                </div>
              </section>
            </div>
          ) : activeTab === 'connections' ? (
            <ShadowPaperPanel
              apiBase={apiBase}
              data={liveData}
              error={apiError}
              loading={apiLoading}
              liveSync={liveSync}
              lastUpdatedTs={lastUpdatedTs}
              onSaveApiBase={handleSaveApiBase}
              onRefresh={() => fetchPaperSnapshot(apiBase)}
              onToggleLiveSync={setLiveSync}
            />
          ) : activeTab === 'proxies' ? (
            <div className="flex flex-col gap-4">
              <div className="bento-card flex flex-wrap items-start justify-between gap-3 p-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
                      方案 C 狀態桶（6 個波動 × 時間分類）
                    </h2>
                    <span className="rounded-full bg-[#3B82F6]/[0.14] px-2.5 py-0.5 text-[11px] font-semibold text-[#2563EB] dark:bg-[#3B82F6]/[0.18] dark:text-[#60A5FA]">
                      即時讀取 /paper.json
                    </span>
                  </div>
                  <p className="mt-1.5 text-[13px] text-slate-500 dark:text-[#8B92A5]">
                    呢 6 個狀態桶全部屬於「方案 C」主帳本，按波動率分位數 × 剩餘時間調節門檻／軟封禁，唔係 6 套獨立策略。綠燈（W_k ≥ 0.7）放行、黃燈（0.4–0.7）拉寬門檻並按 W_k² 降倉、紅燈（&lt; 0.4）軟封禁轉背景純探針。
                  </p>
                  {lastUpdatedTs && liveBuckets && (
                    <div className="tabular-nums mt-1.5 text-[11.5px] text-slate-400 dark:text-[#8B92A5]">
                      上次同步：{new Date(lastUpdatedTs).toLocaleTimeString('zh-Hant', { hour12: false })}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {apiBase && (
                    <button
                      type="button"
                      onClick={() => fetchPaperSnapshot(apiBase)}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-900/[0.08] px-3 text-[12.5px] font-medium text-slate-600 transition-colors hover:bg-slate-900/[0.05] dark:border-white/[0.08] dark:text-[#CBD5E1] dark:hover:bg-white/[0.06]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${apiLoading ? 'animate-spin text-[#3B82F6]' : ''}`}
                      />
                      重新整理
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('connections')}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#3B82F6]/[0.12] px-3 text-[12.5px] font-medium text-[#2563EB] transition-colors hover:bg-[#3B82F6]/[0.18] dark:text-[#60A5FA]"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    連線設定
                  </button>
                </div>
              </div>

              {!apiBase ? (
                <div className="bento-card flex flex-col items-center justify-center gap-2.5 p-10 text-center">
                  <Link2 className="h-8 w-8 text-[#3B82F6]" />
                  <div className="text-[15px] font-semibold text-slate-900 dark:text-white">
                    尚未設定影子後端網址
                  </div>
                  <p className="max-w-md text-[13px] text-slate-500 dark:text-[#8B92A5]">
                    狀態桶頁已停用寫死嘅示範數字，只會顯示後端 <code className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 text-[12px] dark:bg-white/[0.08]">/paper.json</code> 嘅即時 <code className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 text-[12px] dark:bg-white/[0.08]">buckets</code>。請先前往「影子帳本」設定後端網址。
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('connections')}
                    className="mt-1 cursor-pointer rounded-xl bg-[#3B82F6] px-4 py-2 text-[13px] font-medium text-white shadow-[0_2px_10px_rgba(59,130,246,0.35)] hover:bg-[#4F90F8]"
                  >
                    前往設定連線
                  </button>
                </div>
              ) : !liveSync && !liveBuckets ? (
                <div className="bento-card flex flex-wrap items-center justify-between gap-3 p-5 text-[13px] text-slate-600 dark:text-[#CBD5E1]">
                  <span>自動同步 /paper.json 已暫停，暫時未讀取最新狀態桶數據。</span>
                  <button
                    type="button"
                    onClick={() => setLiveSync(true)}
                    className="cursor-pointer rounded-xl bg-[#3B82F6] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#4F90F8]"
                  >
                    恢復即時同步
                  </button>
                </div>
              ) : apiError ? (
                <div className="bento-card flex flex-wrap items-center justify-between gap-3 border-amber-500/30 p-5 text-[13px] text-amber-600 dark:text-amber-400">
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle className="h-5 w-5 shrink-0" />
                    <span>無法讀取 /paper.json 狀態桶數據（{apiError}）。為免誤導，頁面唔會顯示示範數字。</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchPaperSnapshot(apiBase)}
                    className="cursor-pointer rounded-lg border border-amber-500/30 px-3 py-1.5 text-[12px] font-medium hover:bg-amber-500/10"
                  >
                    重試
                  </button>
                </div>
              ) : !liveBuckets ? (
                <div className="bento-card flex items-center justify-center gap-2 p-10 text-[13px] text-slate-500 dark:text-[#8B92A5]">
                  <RefreshCw className="h-4 w-4 animate-spin text-[#3B82F6]" />
                  <span>正在讀取 /paper.json 即時狀態桶數據…</span>
                </div>
              ) : liveBuckets.length === 0 ? (
                <div className="bento-card p-8 text-center text-[13px] text-slate-500 dark:text-[#8B92A5]">
                  後端 <code className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 text-[12px] dark:bg-white/[0.08]">/paper.json</code> 目前回傳咗 0 個狀態桶紀錄。
                </div>
              ) : (
                <div className="bento-card overflow-x-auto p-5">
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="rounded-full bg-[#10B981]/[0.14] px-2.5 py-0.5 font-semibold text-[#059669] dark:text-[#34D399]">
                      ALLOW 放行：{allowCount}
                    </span>
                    <span className="rounded-full bg-amber-500/[0.15] px-2.5 py-0.5 font-semibold text-amber-600 dark:text-amber-400">
                      THROTTLE 降倉：{throttleCount}
                    </span>
                    <span className="rounded-full bg-rose-500/[0.14] px-2.5 py-0.5 font-semibold text-rose-500 dark:text-rose-400">
                      SOFT_BAN 軟封禁：{banCount}
                    </span>
                  </div>

                  <table className="w-full min-w-[580px] text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-slate-900/[0.08] text-slate-500 dark:border-white/[0.06] dark:text-[#8B92A5]">
                        <th className="py-2.5 font-medium">桶 ID</th>
                        <th className="py-2.5 font-medium">波動分位</th>
                        <th className="py-2.5 font-medium">剩餘時間</th>
                        <th className="py-2.5 font-medium">W_k</th>
                        <th className="py-2.5 font-medium">狀態</th>
                        <th className="py-2.5 font-medium">有效 Min_Edge</th>
                        <th className="py-2.5 font-medium">樣本 / 探針</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/[0.05] tabular-nums dark:divide-white/[0.05]">
                      {liveBuckets.map((b) => (
                        <tr key={b.bucket_id}>
                          <td className="py-2.5 font-medium">{b.bucket_id}</td>
                          <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">
                            {b.vol_regime || '--'}
                          </td>
                          <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">
                            {b.time_regime || '--'}
                          </td>
                          <td className="py-2.5 font-semibold">{b.w_k.toFixed(2)}</td>
                          <td className="py-2.5">
                            <span
                              className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                b.state === 'ALLOW'
                                  ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                                  : b.state === 'THROTTLE'
                                    ? 'bg-amber-500/[0.15] text-amber-600 dark:text-amber-400'
                                    : 'bg-rose-500/[0.14] text-rose-500 dark:text-rose-400'
                              }`}
                            >
                              {BUCKET_STATE_LABELS[b.state] || b.state}
                            </span>
                          </td>
                          <td className="py-2.5">{(b.min_edge_k * 100).toFixed(2)}%</td>
                          <td className="py-2.5">
                            {b.sample_count} / {b.probe_count ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : activeTab === 'config' ? (
            <div className="flex flex-col gap-4">
              <div className="bento-card px-5 py-3.5 text-[13px] text-slate-500 dark:text-[#8B92A5]">
                以下參數適用於目前運行中嘅 <strong className="font-semibold text-slate-900 dark:text-white">方案 C（主帳本）</strong>；方案 B 僅為無軟封禁／熔斷嘅對照帳本。
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {[
                  ['Late-Window 進場時間', 'T ∈ [16s, 90s]（≤15s 禁開倉）'],
                  ['目標賣一價區間', '$0.15 – $0.94（TWAP60 價值區）'],
                  ['Student-t 自由度', 'ν = 5.0（範圍 3–5）'],
                  ['EWMA 波動率混合', 'λ = 0.96（30% 快 + 70% 10m）'],
                  ['基準安全邊際 Base_Edge', '3.00%（扣費與滑點後淨 EV）'],
                  ['分數凱利 / 分層上限', '0.18 × f*（價值 2% / 高勝率 4%）'],
                  ['擬真執行延遲', '隨機 150 – 250 ms + Book Walking'],
                  ['Hard Watchdog 熔斷', '日回撤 ≥ 3.5% 或連虧 ≥ 5 輪'],
                ].map(([k, v]) => (
                  <div key={k} className="bento-card flex items-center justify-between p-5">
                    <span className="text-[13.5px] text-slate-500 dark:text-[#8B92A5]">{k}</span>
                    <span className="tabular-nums text-[13.5px] font-semibold text-slate-900 dark:text-white">
                      {v}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bento-card flex flex-col gap-3 p-6">
              <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
                Python 離線 Platt Scaling 校準指令
              </h2>
              <p className="text-[13px] text-slate-500 dark:text-[#8B92A5]">
                當影子資料庫累積 ≥ 30 筆已結算交易後，可執行以下指令產出校準檔 <code className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 dark:bg-white/[0.08]">calibration.json</code>：
              </p>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-[12.5px] text-slate-100 dark:bg-[#0B0D13]">
                python3 scripts/calibrate_platt.py --db /data/shadow.db --out /data/calibration.json
              </pre>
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
