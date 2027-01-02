import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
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
  ShieldAlert,
  ShieldCheck,
  Sun,
  Wallet,
} from 'lucide-react';
import { Sidebar, type NavTabId } from './components/Sidebar';
import { MobileTabBar } from './components/MobileTabBar';
import { ShadowPaperPanel } from './components/ShadowPaperPanel';
import { DiscordSettingsPanel } from './components/DiscordSettingsPanel';
import { LatencyHealthCard } from './components/LatencyHealthCard';
import { ToggleSwitch } from './components/ToggleSwitch';
import { SparklineChart } from './components/SparklineChart';
import { WavyProgressBar } from './components/WavyProgressBar';
import {
  TrafficTrendChart,
  type TrafficPoint,
} from './components/TrafficTrendChart';
import type {
  ActiveConfigSummary,
  BucketState,
  PaperPayload,
} from './types/paper';
import {
  getSavedAdminTokenForBase,
  isAllowedBackendUrl,
} from './utils/auth';
import {
  formatFeePct,
  formatSignedPct,
  isModernTwapBackend,
  mergeActiveConfig,
  parseBackendMajorVersion,
  parseBackendVersionLabel,
} from './utils/format';

type ThemeMode = 'dark' | 'light';

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const BUCKET_STATE_LABELS: Record<BucketState, string> = {
  ALLOW: 'ALLOW 放行',
  THROTTLE: 'THROTTLE 降倉',
  SOFT_BAN: 'SOFT_BAN 軟封禁',
};

const TAB_TITLES: Record<NavTabId, string> = {
  dashboard: '5m 影子交易',
  connections: '影子帳本 (/paper)',
  proxies: '狀態桶（方案 C 分類）',
  config: '風控參數與 Discord 通知',
  tools: 'Platt 離線校準',
};

// Fallback parameters matching current v12.5 4-asset TWAP60 lock-in defaults when backend is offline
const DEFAULT_ACTIVE_CONFIG: ActiveConfigSummary = {
  market_asset: 'eth',
  extra_market_assets: ['btc', 'sol', 'xrp'],
  taker_fee_rate: 0.01,
  window_min_secs: 20,
  window_max_secs: 60,
  price_min: 0.9,
  price_max: 0.96,
  high_price_max_secs: 60,
  student_t_df: 5.0,
  student_t_scale_mode: 'iqr',
  pricing_dist: 'normal',
  vol_model: 'short_term',
  sigma_min: 0.000025,
  har_rv_floor: false,
  oracle_noise_usd: 0.04,
  oracle_noise_bps: 0.35,
  base_edge: 0.01,
  pre_twap_min_edge: 0.01,
  value_min_edge: 0.01,
  min_roi_pct: 0.0,
  market_prior_alpha: 1.0,
  market_prior_mode: 'logit',
  max_model_market_divergence: 0.2,
  max_entry_spread: 0.06,
  entry_confirm_secs: 1.0,
  entry_min_obi: -0.75,
  entry_obi_min_depth: 10.0,
  max_ask_drop_2s: 0.2,
  max_adverse_fill_drop: 0.03,
  max_adverse_fill_slippage: 0.04,
  vol_shock_ratio_max: 2.2,
  kelly_multiplier: 0.15,
  max_exposure_pct: 0.015,
  max_value_exposure_pct: 0.015,
  max_high_price_exposure_pct: 0.015,
  max_bucket_exposure_pct: 0.015,
  max_trades_per_bucket: 1,
  maker_enabled: false,
  maker_min_margin: 0.055,
  maker_max_secs: 260,
  maker_min_p_true: 0.55,
  maker_price_min: 0.15,
  maker_price_max: 0.85,
  maker_rebate_rate: 0.2,
  maker_min_spread: 0.04,
  maker_two_sided: true,
  maker_lot_shares: 3.0,
  maker_min_fv_edge: 0.0,
  maker_fill_cooldown_secs: 3.0,
  perp_guard_enabled: true,
  latency_min_ms: 150,
  latency_max_ms: 650,
  sign_latency_min_ms: 3,
  sign_latency_max_ms: 10,
  submit_latency_min_ms: 120,
  submit_latency_max_ms: 220,
  queue_latency_min_ms: 30,
  queue_latency_max_ms: 85,
  tail_spike_prob: 0.1,
  tail_spike_min_ms: 100,
  tail_spike_max_ms: 250,
  clob_rtt_probe_enabled: true,
  watchdog_enabled: false,
  watchdog_max_daily_drawdown_pct: 0.035,
  watchdog_max_consec_losses: 6,
  watchdog_consec_cooldown_mins: 60,
  live_trading_enabled: false,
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
    if (saved !== null) return saved.trim().replace(/\/+$/, '');
  } catch {
    // Ignore storage access errors
  }
  return (import.meta.env.VITE_SHADOW_API_URL || '').trim().replace(/\/+$/, '');
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Live /paper.json polling toggle (strictly read-only; never controls backend trading)
  const [liveSync, setLiveSync] = useState(true);

  // Shared live /paper.json state across Overview, ShadowPaperPanel, and Buckets tab
  const [apiBase, setApiBase] = useState<string>(getSavedApiBase);
  const [liveData, setLiveData] = useState<PaperPayload | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiLoading, setApiLoading] = useState<boolean>(false);
  const [lastUpdatedTs, setLastUpdatedTs] = useState<number | null>(null);
  const requestIdRef = useRef(0);
  const apiBaseRef = useRef(apiBase);
  useEffect(() => {
    apiBaseRef.current = apiBase;
  }, [apiBase]);
  const lastEvalTsRef = useRef<number | null>(null);
  const lastWindowIdRef = useRef<string | null>(null);
  const latestRemainingRef = useRef<number | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);

  // Strictly real sampled history from /paper.json (no fabricated fallback numbers)
  const [windowRemaining, setWindowRemaining] = useState<number | null>(null);
  const [upSeries, setUpSeries] = useState<number[]>([]);
  const [downSeries, setDownSeries] = useState<number[]>([]);
  const [trendData, setTrendData] = useState<TrafficPoint[]>([]);

  // UI feedback
  const [copiedApi, setCopiedApi] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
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
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      lastEvalTsRef.current = null;
      latestRemainingRef.current = null;
      setLiveData(null);
      setApiError(null);
      setApiLoading(false);
      setLastUpdatedTs(null);
      setWindowRemaining(null);
      setUpSeries([]);
      setDownSeries([]);
      setTrendData([]);
      return;
    }
    if (!isAllowedBackendUrl(cleaned)) {
      setApiError('後端網址無效或非 HTTPS');
      setApiLoading(false);
      return;
    }

    activeAbortRef.current?.abort();
    const reqId = ++requestIdRef.current;
    const controller = new AbortController();
    activeAbortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 6000);
    setApiLoading(true);
    try {
      const res = await fetch(`${cleaned}/paper.json`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const raw: unknown = await res.json();
      if (reqId !== requestIdRef.current) return;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('後端回傳格式無效（非 JSON 物件）');
      }
      const json = raw as PaperPayload;

      setLiveData(json);
      setApiError(null);
      setLastUpdatedTs(Date.now());

      if (typeof json.active_window?.time_remaining_s === 'number') {
        latestRemainingRef.current = json.active_window.time_remaining_s;
        setWindowRemaining(json.active_window.time_remaining_s);
      } else {
        latestRemainingRef.current = null;
        setWindowRemaining(null);
      }

      const activeWinId = json.active_window?.window_id;
      const ev = json.last_eval;
      const evalMatchesWin = Boolean(activeWinId && ev?.window_id === activeWinId);
      const evalKey =
        evalMatchesWin && typeof ev?.eval_ts === 'number' ? ev.eval_ts : null;

      if (activeWinId && activeWinId !== lastWindowIdRef.current) {
        lastWindowIdRef.current = activeWinId;
        lastEvalTsRef.current = null;
        setUpSeries([]);
        setDownSeries([]);
      }

      const isNewSample = evalKey != null && evalKey !== lastEvalTsRef.current;
      if (isNewSample) {
        lastEvalTsRef.current = evalKey;
        const upPx = ev?.up_best_ask ?? json.active_window?.up_best_ask;
        const dnPx = ev?.dn_best_ask ?? json.active_window?.down_best_ask;
        if (typeof upPx === 'number' && Number.isFinite(upPx) && upPx > 0) {
          setUpSeries((prev) => [...prev.slice(-23), upPx]);
        }
        if (typeof dnPx === 'number' && Number.isFinite(dnPx) && dnPx > 0) {
          setDownSeries((prev) => [...prev.slice(-23), dnPx]);
        }
        if (
          typeof ev?.up_p_fair === 'number' &&
          Number.isFinite(ev.up_p_fair) &&
          typeof ev?.dn_p_fair === 'number' &&
          Number.isFinite(ev.dn_p_fair)
        ) {
          const tsLabel = new Date(evalKey * 1000).toLocaleTimeString('zh-Hant', {
            hourCycle: 'h23',
          });
          setTrendData((prev) => [
            ...prev.slice(-39),
            {
              time: tsLabel,
              upload: Number((ev.up_p_fair * 100).toFixed(1)),
              download: Number((ev.dn_p_fair * 100).toFixed(1)),
            },
          ]);
        }
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      if (timedOut) {
        setApiError('連線逾時（>6s）');
      } else if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      } else {
        setApiError(err instanceof Error ? err.message : '無法連線至影子後端');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      if (reqId === requestIdRef.current) {
        setApiLoading(false);
      }
    }
  }, []);

  const handleToggleLiveSync = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setLiveSync((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (!resolved) {
        requestIdRef.current += 1;
        activeAbortRef.current?.abort();
        activeAbortRef.current = null;
        setApiLoading(false);
      }
      return resolved;
    });
  }, []);

  const handleSaveApiBase = useCallback(
    (url: string) => {
      const cleaned = url.trim().replace(/\/+$/, '');
      if (cleaned && !isAllowedBackendUrl(cleaned)) {
        setApiError('後端網址必須使用 https://（本機測試可允許 http://localhost 或 http://127.0.0.1）');
        return;
      }
      requestIdRef.current += 1;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      lastWindowIdRef.current = null;
      lastEvalTsRef.current = null;
      latestRemainingRef.current = null;
      setUpSeries([]);
      setDownSeries([]);
      setTrendData([]);
      setWindowRemaining(null);
      setLiveData(null);
      setApiError(null);
      setApiLoading(false);
      setLastUpdatedTs(null);
      setApiBase(cleaned);
      try {
        window.localStorage.setItem('shadow_api_url', cleaned);
      } catch {
        // Ignore storage access errors
      }
      if (cleaned && cleaned === apiBase) {
        void fetchPaperSnapshot(cleaned);
      }
    },
    [apiBase, fetchPaperSnapshot]
  );

  // Adaptive non-overlapping polling for /paper.json (1s in Late-Window 16–95s, 2.5s outside),
  // paused while tab is hidden and immediately refreshed on return to visible.
  useEffect(() => {
    if (!apiBase || !liveSync) {
      requestIdRef.current += 1;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;
    let cycleGen = 0;

    const getPollDelayMs = () => {
      const rem = latestRemainingRef.current;
      return rem != null && rem >= 16 && rem <= 95 ? 1000 : 2500;
    };

    const scheduleNext = (gen: number) => {
      if (cancelled || gen !== cycleGen || document.visibilityState === 'hidden') return;
      if (timerId != null) {
        window.clearTimeout(timerId);
      }
      timerId = window.setTimeout(() => {
        timerId = null;
        void runCycle(gen);
      }, getPollDelayMs());
    };

    const runCycle = async (gen: number) => {
      if (cancelled || gen !== cycleGen || document.visibilityState === 'hidden') return;
      await fetchPaperSnapshot(apiBase);
      scheduleNext(gen);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        cycleGen += 1;
        if (timerId != null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        requestIdRef.current += 1;
        activeAbortRef.current?.abort();
        activeAbortRef.current = null;
      } else if (!cancelled) {
        cycleGen += 1;
        if (timerId != null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        void runCycle(cycleGen);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    void runCycle(cycleGen);

    return () => {
      cancelled = true;
      cycleGen += 1;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (timerId != null) {
        window.clearTimeout(timerId);
      }
      requestIdRef.current += 1;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
    };
  }, [apiBase, liveSync, fetchPaperSnapshot]);

  // Smooth 1-second local countdown decrement strictly from live window remaining
  const hasWindowRemaining = typeof liveData?.active_window?.time_remaining_s === 'number';
  useEffect(() => {
    if (!liveSync || !hasWindowRemaining) return;
    const timer = window.setInterval(() => {
      setWindowRemaining((prev) => {
        const next = prev != null ? Math.max(0, prev - 1) : null;
        latestRemainingRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveSync, hasWindowRemaining]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const copyTextSafe = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const handleCopyApi = async () => {
    if (!apiBase) return;
    if (await copyTextSafe(apiBase)) {
      setCopiedApi(true);
      window.setTimeout(() => setCopiedApi(false), 1800);
    }
  };

  const handleCopyCmd = async (id: string, text: string) => {
    if (await copyTextSafe(text)) {
      setCopiedCmd(id);
      window.setTimeout(() => setCopiedCmd((cur) => (cur === id ? null : cur)), 1800);
    }
  };

  const handleRefreshGate = () => {
    if (refreshingGate) return;
    setRefreshingGate(true);
    if (apiBase) {
      void fetchPaperSnapshot(apiBase);
    }
    window.setTimeout(() => setRefreshingGate(false), 750);
  };

  // Runtime Hard Watchdog switch (calls backend POST /api/watchdog/config)
  const [wdToggling, setWdToggling] = useState(false);
  const [wdToggleFeedback, setWdToggleFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const wdFeedbackTimerRef = useRef<number | null>(null);
  const wdAbortRef = useRef<AbortController | null>(null);
  const wdTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (wdFeedbackTimerRef.current != null) {
        window.clearTimeout(wdFeedbackTimerRef.current);
      }
      if (wdTimeoutRef.current != null) {
        window.clearTimeout(wdTimeoutRef.current);
      }
      wdAbortRef.current?.abort();
    };
  }, []);

  const showWdFeedback = useCallback(
    (kind: 'success' | 'error', text: string, ttlMs = 5000) => {
      setWdToggleFeedback({ kind, text });
      if (wdFeedbackTimerRef.current != null) {
        window.clearTimeout(wdFeedbackTimerRef.current);
      }
      wdFeedbackTimerRef.current = window.setTimeout(() => {
        setWdToggleFeedback(null);
        wdFeedbackTimerRef.current = null;
      }, ttlMs);
    },
    []
  );

  const handleToggleWatchdog = useCallback(
    async (nextEnabled: boolean) => {
      if (wdToggling) return;
      const cleaned = apiBase.trim().replace(/\/+$/, '');
      if (!cleaned || !isAllowedBackendUrl(cleaned)) {
        showWdFeedback('error', '後端網址無效或非 HTTPS', 7000);
        return;
      }
      if (wdTimeoutRef.current != null) {
        window.clearTimeout(wdTimeoutRef.current);
      }
      wdAbortRef.current?.abort();
      const ctrl = new AbortController();
      let timedOut = false;
      wdAbortRef.current = ctrl;
      wdTimeoutRef.current = window.setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, 10000);
      setWdToggling(true);
      setWdToggleFeedback(null);
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const tok = getSavedAdminTokenForBase(cleaned);
        if (tok) headers['X-Admin-Token'] = tok;
        const res = await fetch(`${cleaned}/api/watchdog/config`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ enabled: nextEnabled }),
          signal: ctrl.signal,
        });
        if (apiBaseRef.current.trim().replace(/\/+$/, '') !== cleaned) return;
        if (res.status === 404) {
          showWdFeedback(
            'error',
            '後端尚未部署 Watchdog 開關 API（請先 fly deploy）',
            8000
          );
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (apiBaseRef.current.trim().replace(/\/+$/, '') !== cleaned) return;
        if (res.status === 401) {
          showWdFeedback(
            'error',
            '需先喺「風控參數與 Discord 通知」填寫管理密碼（ADMIN_TOKEN）',
            8000
          );
          return;
        }
        if (!res.ok || json?.ok !== true) {
          showWdFeedback(
            'error',
            json?.error || `切換失敗（HTTP ${res.status}）`,
            7000
          );
          return;
        }
        setLiveData((prev) => {
          if (!prev) return prev;
          const updatedWd = json.watchdog
            ? json.watchdog
            : prev.watchdog
              ? {
                  ...prev.watchdog,
                  enabled: nextEnabled,
                  enabled_overridden: true,
                  ...(nextEnabled
                    ? {}
                    : {
                        kill_switch_active: false,
                        trigger_reason: null,
                        trigger_kind: null,
                        triggered_at_ts: null,
                      }),
                }
              : prev.watchdog;
          return {
            ...prev,
            watchdog: updatedWd,
            active_config: prev.active_config
              ? { ...prev.active_config, watchdog_enabled: nextEnabled }
              : prev.active_config,
          };
        });
        showWdFeedback(
          'success',
          json.message ||
            (nextEnabled ? 'Hard Watchdog 已啟用' : 'Hard Watchdog 已停用（不鎖倉）'),
          4500
        );
        void fetchPaperSnapshot(cleaned);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (timedOut && apiBaseRef.current.trim().replace(/\/+$/, '') === cleaned) {
            showWdFeedback('error', 'Watchdog 切換逾時（10s），請確認後端狀態後重試', 7000);
          }
          return;
        }
        if (apiBaseRef.current.trim().replace(/\/+$/, '') !== cleaned) return;
        showWdFeedback(
          'error',
          err instanceof Error ? err.message : '網路錯誤',
          7000
        );
      } finally {
        if (wdAbortRef.current === ctrl) {
          if (wdTimeoutRef.current != null) {
            window.clearTimeout(wdTimeoutRef.current);
            wdTimeoutRef.current = null;
          }
          setWdToggling(false);
        }
      }
    },
    [apiBase, wdToggling, fetchPaperSnapshot, showWdFeedback]
  );

  // Derived Plan C metrics strictly from live /paper.json (zero fabricated fallback numbers)
  const bankroll = liveData?.plan_c?.bankroll ?? null;
  const peakBankroll =
    typeof liveData?.watchdog?.daily_peak_bankroll === 'number' &&
    liveData.watchdog.daily_peak_bankroll > 0
      ? liveData.watchdog.daily_peak_bankroll
      : null;
  const backendVersion = liveData?.strategy_version ?? null;
  const backendEpoch = liveData?.ledger_epoch ?? null;
  const backendMajor = parseBackendMajorVersion(backendVersion);
  const backendVersionLabel = parseBackendVersionLabel(backendVersion);
  const hasLiveConfig = Boolean(liveData?.active_config);
  const cfg = mergeActiveConfig(liveData?.active_config, DEFAULT_ACTIVE_CONFIG);
  const isBackendV9 = Boolean(backendVersion?.includes('v9'));
  const isBackendV6Opt = Boolean(backendVersion?.includes('v6opt'));
  const isBackendV8 = Boolean(backendVersion?.includes('v8'));
  const isBackendV7 = Boolean(backendVersion?.includes('v7'));
  const isBackendV6 = Boolean(backendVersion?.includes('v6'));
  const activeAssetUpper = (
    liveData?.active_config?.market_asset ??
    (liveData?.active_window?.window_id?.startsWith('btc-')
      ? 'btc'
      : liveData?.active_window?.window_id?.startsWith('eth-')
        ? 'eth'
        : isBackendV8 || isBackendV7 || isBackendV6
          ? 'btc'
          : 'eth')
  ).toUpperCase();
  const extraAssetsUpper = (cfg.extra_market_assets ?? []).map((a) => a.toUpperCase());
  const allAssetsLabel = [activeAssetUpper, ...extraAssetsUpper].join('/');
  const activeFeeRate =
    liveData?.active_config?.taker_fee_rate ?? (activeAssetUpper === 'BTC' ? 0.05 : 0.01);
  const evalReason = liveData?.last_eval?.status_reason ?? '';
  const activeGuardAlert = evalReason.startsWith('VOL_SHOCK_PAUSE')
    ? { label: '波動驟升暫停', detail: evalReason, tone: 'rose' as const }
    : evalReason.includes('ASK_CRASHING_2S') || evalReason.includes('PERP_')
      ? { label: '急跌 / Perp 護欄', detail: evalReason, tone: 'rose' as const }
      : evalReason.includes('BUCKET_TRADE_LIMIT') || evalReason.includes('CONCURRENT_BUCKET_CAP')
        ? { label: '同燭台單筆上限', detail: evalReason, tone: 'amber' as const }
        : evalReason.includes('DIVERGENCE')
          ? { label: '模型盤口背離跳過', detail: evalReason, tone: 'amber' as const }
          : evalReason.startsWith('WAITING_OFFICIAL_PRICE_TO_BEAT')
            ? { label: '待鎖定官方 Chainlink K', detail: evalReason, tone: 'amber' as const }
            : evalReason.includes('HIGH_PX_')
              ? {
                  label: `高價負偏態待 ≤${Math.round(cfg.high_price_max_secs)}s`,
                  detail: evalReason,
                  tone: 'amber' as const,
                }
              : evalReason.startsWith('STRIKE_K_UNVERIFIED')
                ? { label: '基準價未驗證跳過', detail: evalReason, tone: 'amber' as const }
                : null;

  const spotPrice =
    typeof liveData?.spot_mid === 'number' && Number.isFinite(liveData.spot_mid) && liveData.spot_mid > 0
      ? liveData.spot_mid
      : null;
  const strikeK =
    typeof liveData?.active_window?.strike_k === 'number' && Number.isFinite(liveData.active_window.strike_k) && liveData.active_window.strike_k > 0
      ? liveData.active_window.strike_k
      : typeof liveData?.last_eval?.strike_k === 'number' && Number.isFinite(liveData.last_eval.strike_k) && liveData.last_eval.strike_k > 0
        ? liveData.last_eval.strike_k
        : null;
  const officialStrikeLocked = Boolean(
    liveData?.active_window?.official_strike_locked ?? liveData?.last_eval?.official_strike_locked
  );
  const evalMatchesWindow = Boolean(
    liveData?.active_window?.window_id &&
    liveData?.last_eval?.window_id &&
    liveData.active_window.window_id === liveData.last_eval.window_id
  );
  const upAsk =
    liveData?.active_window?.up_best_ask ??
    (evalMatchesWindow ? liveData?.last_eval?.up_best_ask : null) ??
    null;
  const downAsk =
    liveData?.active_window?.down_best_ask ??
    (evalMatchesWindow ? liveData?.last_eval?.dn_best_ask : null) ??
    null;
  const upFairProbPct =
    evalMatchesWindow && typeof liveData?.last_eval?.up_p_fair === 'number'
      ? liveData.last_eval.up_p_fair * 100
      : null;
  const downFairProbPct =
    evalMatchesWindow && typeof liveData?.last_eval?.dn_p_fair === 'number'
      ? liveData.last_eval.dn_p_fair * 100
      : null;
  const upEvPct =
    evalMatchesWindow && typeof liveData?.last_eval?.up_ev === 'number'
      ? liveData.last_eval.up_ev * 100
      : null;
  const downEvPct =
    evalMatchesWindow && typeof liveData?.last_eval?.dn_ev === 'number'
      ? liveData.last_eval.dn_ev * 100
      : null;

  const settledTrades = liveData?.plan_c?.settled_trades ?? null;
  const blockedSignals = liveData?.plan_c?.blocked_by_bandit ?? null;
  const dailyDrawdownPct = liveData?.watchdog
    ? liveData.watchdog.daily_drawdown_pct * 100
    : null;
  const tradesGateTargetMatch = liveData?.gates
    ?.find((g) => g.id === 'trades_count')
    ?.target_display?.match(/\d+/);
  const parsedTarget = tradesGateTargetMatch ? Number(tradesGateTargetMatch[0]) : 100;
  const gateTargetTrades =
    Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : 100;
  const gateProgressPct =
    settledTrades != null
      ? Math.min(100, Math.round((settledTrades / gateTargetTrades) * 100))
      : 0;

  // Risk-Parity core MAX_EXPOSURE_PCT synced from backend active_config
  const exposurePct = cfg.max_exposure_pct;
  const exposureUsd =
    bankroll != null ? Number((bankroll * exposurePct).toFixed(2)) : null;
  const availableUsd =
    bankroll != null && exposureUsd != null
      ? Number((bankroll - exposureUsd).toFixed(2))
      : null;

  const inEntryZone =
    windowRemaining != null &&
    windowRemaining >= cfg.window_min_secs &&
    windowRemaining <= cfg.window_max_secs;
  const inNoEntryFinal =
    windowRemaining != null && windowRemaining < cfg.window_min_secs;
  const isPollingActive = Boolean(apiBase && liveSync);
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
  const fh = liveData?.feed_health ?? null;
  const wd = liveData?.watchdog ?? null;
  const wdEnabled = wd ? Boolean(wd.enabled) : Boolean(cfg.watchdog_enabled);
  const wdLocked = Boolean(wd && wdEnabled && wd.kill_switch_active);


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
                apiBase && !liveSync
                  ? 'bg-[#F59E0B]/[0.14] text-[#D97706] ring-1 ring-[#F59E0B]/25 dark:bg-[#F59E0B]/[0.15] dark:text-[#FBBF24] dark:ring-[#F59E0B]/30'
                  : liveData && !apiError
                    ? 'bg-[#10B981]/[0.14] text-[#059669] ring-1 ring-[#10B981]/25 dark:bg-[#10B981]/[0.16] dark:text-[#34D399] dark:ring-[#10B981]/30'
                    : apiError && !liveData
                      ? 'bg-rose-500/[0.14] text-rose-600 ring-1 ring-rose-500/25 dark:text-rose-300'
                      : 'bg-[#F59E0B]/[0.14] text-[#D97706] ring-1 ring-[#F59E0B]/25 dark:bg-[#F59E0B]/[0.15] dark:text-[#FBBF24] dark:ring-[#F59E0B]/30'
              }`}
            >
              {apiBase && !liveSync ? (
                <Pause className="h-3.5 w-3.5" strokeWidth={2.3} />
              ) : liveData && !apiError ? (
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
              ) : apiError ? (
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2.2} />
              ) : (
                <Pause className="h-3.5 w-3.5" strokeWidth={2.3} />
              )}
              <span>
                {apiBase && !liveSync
                  ? '暫停刷新'
                  : liveData && !apiError
                    ? '即時同步'
                    : apiError && liveData
                      ? '同步異常'
                      : apiError
                        ? '連線失敗'
                        : '未連線'}
              </span>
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
                {apiBase && !liveSync
                  ? '目前運行：方案 C（主帳本）· 已暫停自動刷新（後端照常運行）'
                  : liveData && !apiError
                    ? `目前運行：方案 C（主帳本）· /paper.json 即時連線${lastUpdatedTs ? `（${new Date(lastUpdatedTs).toLocaleTimeString('zh-Hant', { hour12: false })}）` : ''}`
                    : apiError && liveData
                      ? `目前運行：方案 C（主帳本）· 更新失敗（${apiError}），顯示上次數據`
                      : apiError
                        ? '目前運行：方案 C（主帳本）· 後端連線失敗'
                        : '目前運行：方案 C（主帳本）· 尚未連線 /paper.json（停用假數據）'}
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
                  apiBase && !liveSync
                    ? 'bg-[#F59E0B]/[0.13] text-[#D97706] ring-1 ring-[#F59E0B]/25 dark:bg-[#F59E0B]/[0.14] dark:text-[#F59E0B]'
                    : liveData && !apiError
                      ? 'bg-[#10B981]/[0.13] text-[#059669] ring-1 ring-[#10B981]/25 dark:bg-[#10B981]/[0.15] dark:text-[#10B981]'
                      : apiError && !liveData
                        ? 'bg-rose-500/[0.13] text-rose-600 ring-1 ring-rose-500/25 dark:text-rose-300'
                        : 'bg-[#F59E0B]/[0.13] text-[#D97706] ring-1 ring-[#F59E0B]/25 dark:bg-[#F59E0B]/[0.14] dark:text-[#F59E0B]'
                }`}
              >
                {apiBase && !liveSync ? (
                  <Pause className="h-3.5 w-3.5" strokeWidth={2.3} />
                ) : liveData && !apiError ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                ) : apiError ? (
                  <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2.2} />
                ) : (
                  <Pause className="h-3.5 w-3.5" strokeWidth={2.3} />
                )}
                <span>
                  {apiBase && !liveSync
                    ? '已暫停刷新'
                    : liveData && !apiError
                      ? '即時同步：方案 C'
                      : apiError && liveData
                        ? '同步異常（舊數據）'
                        : apiError
                          ? '後端連線失敗'
                          : '待連線 /paper.json'}
                </span>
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
                      isPollingActive ? 'opacity-100' : 'opacity-20'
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
                          !liveData
                            ? 'bg-slate-900/[0.06] text-slate-500 dark:bg-white/[0.08] dark:text-[#8B92A5]'
                            : inEntryZone
                              ? 'bg-[#10B981]/[0.13] text-[#059669] dark:bg-[#10B981]/[0.15] dark:text-[#34D399]'
                              : inNoEntryFinal
                                ? 'bg-amber-500/[0.14] text-amber-700 dark:text-amber-300'
                                : 'bg-[#3B82F6]/[0.12] text-[#2563EB] dark:text-[#60A5FA]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            !liveData
                              ? 'bg-slate-400 dark:bg-[#8B92A5]'
                              : inEntryZone
                                ? 'status-dot-pulse bg-[#10B981]'
                                : inNoEntryFinal
                                  ? 'bg-amber-500'
                                  : 'bg-[#3B82F6]'
                          }`}
                        />
                        {!liveData
                          ? apiBase && !liveSync
                            ? '已暫停刷新'
                            : '待連線'
                          : inEntryZone
                            ? `可評估窗口 (${Math.round(cfg.window_min_secs)}–${Math.round(cfg.window_max_secs)}s)`
                            : inNoEntryFinal
                              ? `尾段禁開倉 (≤${Math.max(0, Math.round(cfg.window_min_secs - 1))}s)`
                              : '觀望等待'}
                      </span>
                      {activeGuardAlert && (
                        <span
                          title={activeGuardAlert.detail}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            activeGuardAlert.tone === 'rose'
                              ? 'bg-rose-500/[0.15] text-rose-600 ring-1 ring-rose-500/25 dark:text-rose-300'
                              : 'bg-amber-500/[0.15] text-amber-700 ring-1 ring-amber-500/25 dark:text-amber-300'
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3" />
                          {activeGuardAlert.label}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#3B82F6]/25 bg-[#3B82F6]/[0.12] text-[12px] font-bold tracking-wide text-[#2563EB] dark:border-[#3B82F6]/30 dark:bg-[#3B82F6]/[0.18] dark:text-[#60A5FA]">
                        5M
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-[20px] font-bold leading-tight tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[22px]">
                            {activeAssetUpper}-UpDown-5m
                          </h2>
                          <span className="rounded-md border border-[#3B82F6]/25 bg-[#3B82F6]/[0.12] px-2 py-0.5 text-[11px] font-semibold text-[#2563EB] dark:border-[#3B82F6]/30 dark:bg-[#3B82F6]/[0.18] dark:text-[#60A5FA]">
                            方案 C 主帳本 · Fee {formatFeePct(activeFeeRate)}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              !backendVersion
                                ? 'border-slate-900/[0.06] bg-slate-900/[0.04] text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.05] dark:text-[#8B92A5]'
                                : backendMajor >= 10 || isBackendV9 || isBackendV6Opt || isBackendV8
                                  ? 'border-[#10B981]/25 bg-[#10B981]/[0.12] text-[#059669] dark:text-[#34D399]'
                                  : 'border-amber-500/25 bg-amber-500/[0.12] text-amber-700 dark:text-amber-300'
                            }`}
                            title={
                              backendVersion
                                ? `${backendVersion}${backendEpoch ? ` (${backendEpoch})` : ''}`
                                : '尚未連線後端（顯示 v12.5 TWAP60 4幣預設）'
                            }
                          >
                            {!backendVersion
                              ? 'v12.5 TWAP60 4幣'
                              : backendMajor >= 12
                                ? `${backendVersionLabel ?? 'v12'} ${allAssetsLabel}${cfg.max_trades_per_bucket != null ? ` · 燭限${cfg.max_trades_per_bucket}` : ''}${cfg.maker_enabled === false ? ' · 純 Taker' : ''}`
                                : backendMajor >= 10
                                  ? `${backendVersionLabel ?? 'v10'} · ${cfg.maker_enabled === false ? '純 Taker' : '雙邊護欄版'}`
                                  : isBackendV9
                                    ? 'v9-eth5m（可升 v12.5）'
                                    : backendVersion.includes('twap5')
                                      ? 'v8-twap5（可升 v12.5）'
                                      : isBackendV6Opt
                                        ? 'v6-opt 優化版'
                                        : isBackendV8
                                          ? 'v8'
                                          : isBackendV7
                                            ? 'v7'
                                            : isBackendV6
                                              ? 'v6'
                                              : backendVersion}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                              liveData?.mode && liveData.mode !== 'SHADOW_READ_ONLY'
                                ? 'border-amber-500/30 bg-amber-500/[0.14] text-amber-700 dark:text-amber-300'
                                : 'border-slate-900/[0.06] bg-slate-900/[0.04] text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.05] dark:text-[#8B92A5]'
                            }`}
                          >
                            {!liveData?.mode || liveData.mode === 'SHADOW_READ_ONLY'
                              ? '唯讀影子'
                              : liveData.mode}
                          </span>
                        </div>
                        <p className="mt-1 text-[12px] text-slate-500 dark:text-[#8B92A5]">
                          {cfg.maker_enabled === false
                            ? `單一影子引擎（${allAssetsLabel}）：方案 C 為主帳本（TWAP60 鎖定 · Perp 護欄 Taker），6 個狀態桶屬內部分類；Maker 被動掛單已停用並保留歷史。`
                            : `單一影子引擎（${allAssetsLabel}）：方案 C 為主帳本，6 個狀態桶屬其內部分類，並平行對照 Post-Only Maker。`}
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
                          className={`tabular-nums text-[14px] font-semibold ${
                            inEntryZone
                              ? 'text-[#059669] dark:text-[#34D399]'
                              : inNoEntryFinal
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {windowRemaining != null ? formatCountdown(windowRemaining) : '--:--'}
                        </span>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <span className="flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                          <span>開盤基準價 K</span>
                          {strikeK != null && (
                            <span
                              className={`rounded px-1 py-0 text-[10px] font-semibold ${
                                officialStrikeLocked
                                  ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                                  : 'bg-amber-500/[0.14] text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {officialStrikeLocked ? '✓ 官方' : '代理'}
                            </span>
                          )}
                        </span>
                        <span className="tabular-nums text-[14px] font-semibold text-slate-900 dark:text-white">
                          {strikeK != null
                            ? `$${strikeK.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            : '--'}
                        </span>
                      </div>
                      <div className="hidden flex-col gap-0.5 sm:flex">
                        <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                          {activeAssetUpper} 現貨 S_t
                        </span>
                        <span className="tabular-nums text-[14px] font-semibold text-[#14B8A6] dark:text-[#2DD4BF]">
                          {spotPrice != null
                            ? `$${spotPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            : '--'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Refresh Polling Toggle (Explicitly Local UI Sync Only) */}
                  <div className="relative z-10 flex shrink-0 flex-col items-center gap-1.5">
                    <button
                      id="power-toggle-btn"
                      type="button"
                      onClick={() => handleToggleLiveSync((s) => !s)}
                      aria-label={liveSync ? '暫停前端自動刷新（不影響後端）' : '恢復前端自動刷新'}
                      title={liveSync ? '暫停前端自動刷新（不影響後端運行）' : '恢復前端自動刷新'}
                      className={`flex h-[56px] w-[56px] cursor-pointer items-center justify-center rounded-full bg-[#3B82F6] text-white transition-all duration-200 hover:scale-[1.04] hover:bg-[#4F90F8] active:scale-[0.94] sm:h-[66px] sm:w-[66px] ${
                        isPollingActive ? 'power-glow-active' : 'power-glow-paused bg-[#2563EB]/80'
                      }`}
                    >
                      {liveSync ? (
                        <Pause className="h-6 w-6 fill-white sm:h-7 sm:w-7" strokeWidth={1.8} />
                      ) : (
                        <Play
                          className="ml-0.5 h-6 w-6 fill-white sm:ml-1 sm:h-7 sm:w-7"
                          strokeWidth={1.8}
                        />
                      )}
                    </button>
                    <span className="whitespace-nowrap text-[10.5px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      {liveSync ? '暫停刷新' : '恢復刷新'}
                    </span>
                  </div>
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
                        模型 {upFairProbPct != null ? `${upFairProbPct.toFixed(1)}%` : '--'}
                      </span>
                    </div>

                    <div className="tabular-nums text-[24px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[28px]">
                      {upAsk != null ? `$${upAsk.toFixed(2)}` : '--'}
                      <span className="ml-1 text-[11.5px] font-medium text-slate-500 dark:text-[#8B92A5] sm:ml-1.5 sm:text-[13px]">
                        賣一
                      </span>
                    </div>
                    <div
                      className={`tabular-nums mt-0.5 text-[11.5px] font-medium sm:mt-1 sm:text-[12px] ${
                        upEvPct != null && upEvPct > 0
                          ? 'text-[#059669] dark:text-[#34D399]'
                          : 'text-slate-500 dark:text-[#8B92A5]'
                      }`}
                    >
                      後端 EV{' '}
                      {upEvPct != null ? formatSignedPct(upEvPct, 2) : '--'}
                    </div>
                  </div>

                  <div className="mt-2">
                    <SparklineChart
                      data={upSeries}
                      strokeColor="#2DD4BF"
                      gradientId="sparkUploadGrad"
                      isPaused={!isPollingActive}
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
                        模型 {downFairProbPct != null ? `${downFairProbPct.toFixed(1)}%` : '--'}
                      </span>
                    </div>

                    <div className="tabular-nums text-[24px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[28px]">
                      {downAsk != null ? `$${downAsk.toFixed(2)}` : '--'}
                      <span className="ml-1 text-[11.5px] font-medium text-slate-500 dark:text-[#8B92A5] sm:ml-1.5 sm:text-[13px]">
                        賣一
                      </span>
                    </div>
                    <div
                      className={`tabular-nums mt-0.5 text-[11.5px] font-medium sm:mt-1 sm:text-[12px] ${
                        downEvPct != null && downEvPct > 0
                          ? 'text-[#059669] dark:text-[#34D399]'
                          : 'text-slate-500 dark:text-[#8B92A5]'
                      }`}
                    >
                      後端 EV{' '}
                      {downEvPct != null ? formatSignedPct(downEvPct, 2) : '--'}
                    </div>
                  </div>

                  <div className="mt-2">
                    <SparklineChart
                      data={downSeries}
                      strokeColor="#3B82F6"
                      gradientId="sparkDownloadGrad"
                      isPaused={!isPollingActive}
                      height={48}
                    />
                  </div>
                </div>
              </section>

              {/* Row 2: Read-only Ledger Architecture Strip (2 : 1 : 1) */}
              <section
                aria-label="帳本架構與即時防護狀態"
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
                    <span
                      className={`inline-flex items-center rounded-full border px-3 py-1 text-[12px] font-medium ${
                        cfg.maker_enabled === false
                          ? 'border-slate-900/[0.08] bg-slate-900/[0.04] text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#8B92A5]'
                          : 'border-[#14B8A6]/25 bg-[#14B8A6]/[0.1] text-[#0D9488] dark:text-[#2DD4BF]'
                      }`}
                    >
                      {cfg.maker_enabled === false
                        ? 'Maker · 已停用（保留歷史）'
                        : 'Maker · Post-Only 掛單對照'}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-amber-500/20 bg-amber-500/[0.1] px-3 py-1 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                      純探針 · 僅訊號被攔截時記錄
                    </span>
                  </div>

                  <p className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                    四個帳本來自同一套唯讀影子引擎（{backendVersion ?? 'plan-c-v12.5-twap-lock-4asset'}）；方案 B、Maker 同純探針只作平行對照，唔會切換正在運行嘅策略。
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px] text-slate-500 dark:text-[#8B92A5]">
                    <span className="rounded bg-slate-900/[0.04] px-1.5 py-0.5 dark:bg-white/[0.05]">同座標 CEX TWAP60</span>
                    <span className="rounded bg-slate-900/[0.04] px-1.5 py-0.5 dark:bg-white/[0.05]">
                      {cfg.vol_model === 'short_term'
                        ? '短窗波動 σ-short'
                        : cfg.har_rv_floor
                          ? '防倒拖 HAR-RV'
                          : cfg.vol_model || '短窗波動率'}
                    </span>
                    <span className="rounded bg-slate-900/[0.04] px-1.5 py-0.5 dark:bg-white/[0.05]">
                      價帶 ${cfg.price_min.toFixed(2)}–${cfg.price_max.toFixed(2)}
                    </span>
                    <span className="rounded bg-slate-900/[0.04] px-1.5 py-0.5 dark:bg-white/[0.05]">
                      上限 {(cfg.max_exposure_pct * 100).toFixed(1)}%/bkt {((cfg.max_bucket_exposure_pct ?? cfg.max_exposure_pct) * 100).toFixed(1)}%
                    </span>
                    {cfg.max_trades_per_bucket != null && (
                      <span className="rounded bg-slate-900/[0.04] px-1.5 py-0.5 dark:bg-white/[0.05]">
                        bkt_n={cfg.max_trades_per_bucket}
                      </span>
                    )}
                    <span className="rounded bg-slate-900/[0.04] px-1.5 py-0.5 dark:bg-white/[0.05]">
                      尾盤 {Math.round(cfg.window_min_secs)}–{Math.round(cfg.window_max_secs)}s
                    </span>
                  </div>
                </div>

                {/* Real Read-only Feed/Eval Guard Card */}
                <button
                  type="button"
                  onClick={() => setActiveTab('connections')}
                  className="bento-card flex min-h-[68px] cursor-pointer flex-col items-start justify-center gap-1.5 px-4 py-3.5 text-left sm:px-5"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      行情保護狀態
                    </span>
                    {fh ? (
                      fh.all_healthy ? (
                        <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-amber-500" />
                      )
                    ) : (
                      <Shield className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                  <div
                    className={`text-[14.5px] font-bold ${
                      !fh
                        ? 'text-slate-400 dark:text-[#8B92A5]'
                        : fh.all_healthy
                          ? 'text-[#059669] dark:text-[#34D399]'
                          : 'text-amber-600 dark:text-amber-300'
                    }`}
                  >
                    {!fh ? '待連線' : fh.all_healthy ? '三路正常' : fh.status}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#8B92A5]">
                    唯讀狀態 · Fail-Closed
                  </div>
                </button>

                {/* Hard Watchdog Card with Live Toggle Switch */}
                <div className="bento-card flex min-h-[68px] flex-col items-start justify-center gap-1.5 px-4 py-3.5 text-left sm:px-5">
                  <div className="flex w-full items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('connections')}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-[#8B92A5] dark:hover:text-white"
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md ${
                          !wd || !wdEnabled
                            ? 'bg-slate-900/[0.06] text-slate-400 dark:bg-white/[0.07]'
                            : wdLocked
                              ? 'bg-rose-500 text-white shadow-[0_0_10px_rgba(244,63,94,0.35)]'
                              : 'bg-[#10B981] text-white shadow-[0_0_10px_rgba(16,185,129,0.3)]'
                        }`}
                      >
                        <Shield className="h-[12px] w-[12px]" strokeWidth={2.2} />
                      </span>
                      <span>Hard Watchdog</span>
                    </button>
                    <ToggleSwitch
                      checked={Boolean(wd && wdEnabled)}
                      disabled={!wd || wdToggling}
                      onChange={(next) => {
                        void handleToggleWatchdog(next);
                      }}
                      ariaLabel={
                        wdEnabled
                          ? '停用 Hard Watchdog 熔斷保護'
                          : '啟用 Hard Watchdog 熔斷保護'
                      }
                      size="sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('connections')}
                    className={`cursor-pointer text-left text-[14.5px] font-bold ${
                      !wd
                        ? 'text-slate-400 dark:text-[#8B92A5]'
                        : !wdEnabled
                          ? 'text-slate-500 dark:text-[#9CA3AF]'
                          : wdLocked
                            ? 'text-rose-500 dark:text-rose-400'
                            : 'text-[#059669] dark:text-[#34D399]'
                    }`}
                  >
                    {!wd
                      ? '待連線'
                      : wdToggling
                        ? '切換中...'
                        : !wdEnabled
                          ? '已停用'
                          : wdLocked
                            ? '已觸發熔斷'
                            : '保護中'}
                  </button>
                  <div
                    className={`tabular-nums w-full truncate text-[11px] ${
                      wdToggleFeedback
                        ? wdToggleFeedback.kind === 'error'
                          ? 'font-medium text-rose-500 dark:text-rose-300'
                          : 'font-medium text-[#059669] dark:text-[#34D399]'
                        : 'text-slate-500 dark:text-[#8B92A5]'
                    }`}
                    title={wdToggleFeedback?.text}
                  >
                    {wdToggleFeedback
                      ? wdToggleFeedback.text
                      : wd
                        ? `連虧 ${wd.consecutive_losses} / ${wd.max_consec_losses ?? cfg.watchdog_max_consec_losses} · 回撤 ${(wd.daily_drawdown_pct * 100).toFixed(2)}%${!wdEnabled ? '（不鎖倉）' : ''}`
                        : '連敗冷卻自動重置／手動解鎖'}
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
                      {!liveSync
                        ? '刷新已暫停'
                        : apiError && !liveData
                          ? '連線失敗'
                          : apiError
                            ? '同步異常'
                            : liveData
                              ? '即時同步中'
                              : apiBase
                                ? '等待連線'
                                : '未設定網址'}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="bento-subcard flex items-center justify-between gap-2 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                          {liveData?.mode || 'SHADOW_READ_ONLY'}
                        </div>
                        <div className="tabular-nums text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                          {!liveSync
                            ? '已暫停同步 /paper.json'
                            : windowRemaining != null && windowRemaining >= 16 && windowRemaining <= 95
                              ? '尾盤 1.0s 同步 /paper.json'
                              : '平時 2.5s 同步 /paper.json'}
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={liveSync}
                        onChange={handleToggleLiveSync}
                        ariaLabel="切換自動同步"
                        size="sm"
                      />
                    </div>

                    <button
                      id="overview-discord-shortcut"
                      type="button"
                      onClick={() => setActiveTab('config')}
                      className="bento-subcard flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06]"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2 text-[12px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                        <Bell className="h-3.5 w-3.5 shrink-0 text-[#5865F2] dark:text-[#818CF8]" />
                        <span className="truncate">
                          Discord 通知：
                          {!liveData
                            ? '待連線'
                            : liveData.notifications?.discord_enabled
                              ? '已連接'
                              : '未設定'}
                        </span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </button>
                  </div>
                </div>

                {/* Launch Gate Progress Card (Accessible non-nested interactive controls) */}
                <div className="bento-card flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setActiveTab('connections')}
                        className="cursor-pointer text-[13px] font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-[#8B92A5] dark:hover:text-white"
                      >
                        上線閘門進度
                      </button>
                      <div className="flex items-center gap-1 text-slate-400 dark:text-[#8B92A5]">
                        <button
                          type="button"
                          onClick={handleRefreshGate}
                          aria-label="重新整理上線閘門進度"
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              refreshingGate ? 'animate-spin text-[#3B82F6]' : ''
                            }`}
                            strokeWidth={1.9}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('connections')}
                          aria-label="檢視影子帳本詳情"
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-slate-900/[0.05] hover:text-slate-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                        >
                          <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
                        </button>
                      </div>
                    </div>
                    <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                      目標 ≥ {gateTargetTrades} 筆影子成交
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('connections')}
                    className="flex w-full cursor-pointer flex-col gap-2.5 text-left"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="tabular-nums text-[24px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                        {settledTrades != null ? `${gateProgressPct}%` : '--'}
                      </span>
                      <span className="tabular-nums text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                        {settledTrades != null
                          ? `${settledTrades} / ${gateTargetTrades} 筆`
                          : '待連線 /paper.json'}
                      </span>
                    </div>
                    <WavyProgressBar percent={gateProgressPct} />
                  </button>
                </div>

                {/* Market Feeds Card (Real Binance + Coinbase + Polymarket CLOB latencies) */}
                <button
                  type="button"
                  onClick={() => setActiveTab('connections')}
                  className="bento-card flex cursor-pointer flex-col justify-between gap-3 p-5 text-left"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      <Activity className="h-3.5 w-3.5" strokeWidth={1.9} />
                      行情源延遲
                    </span>
                    <div className="flex items-center gap-1.5">
                      {typeof liveData?.eval_latency_us === 'number' &&
                        liveData.eval_latency_us > 0 && (
                          <span
                            title="後端單次策略評估耗時"
                            className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 tabular-nums text-[10.5px] font-medium text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400"
                          >
                            評估{' '}
                            {liveData.eval_latency_us >= 1000
                              ? `${(liveData.eval_latency_us / 1000).toFixed(2)} ms`
                              : `${liveData.eval_latency_us} µs`}
                          </span>
                        )}
                      <ChevronRight
                        className="h-4 w-4 text-slate-400 dark:text-[#8B92A5]"
                        strokeWidth={1.8}
                      />
                    </div>
                  </div>

                  <div className="flex w-full flex-col gap-2">
                    {[
                      {
                        code: 'B',
                        codeCls: 'bg-amber-400/20 text-amber-500',
                        name: 'Binance',
                        ok: fh?.binance_ok ?? null,
                        ms: fh?.binance_age_ms,
                      },
                      {
                        code: 'C',
                        codeCls: 'bg-blue-500/20 text-blue-500',
                        name: 'Coinbase',
                        ok: fh?.coinbase_ok ?? null,
                        ms: fh?.coinbase_age_ms,
                      },
                      {
                        code: 'P',
                        codeCls: 'bg-teal-500/20 text-teal-500',
                        name: 'Polymarket',
                        ok: fh?.polymarket_ok ?? null,
                        ms: fh?.polymarket_age_ms,
                      },
                    ].map((feed) => (
                      <div
                        key={feed.name}
                        className="bento-subcard flex items-center justify-between px-3 py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-bold ${feed.codeCls}`}
                          >
                            {feed.code}
                          </span>
                          <span className="text-[12.5px] font-medium text-slate-700 dark:text-[#E5E7EB]">
                            {feed.name}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1.5 tabular-nums text-[12px] font-medium text-slate-900 dark:text-white">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              feed.ok === true
                                ? 'bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.55)]'
                                : feed.ok === false
                                  ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.55)]'
                                  : 'bg-slate-300 dark:bg-white/20'
                            }`}
                          />
                          {typeof feed.ms === 'number' && feed.ms >= 0 ? `${feed.ms} ms` : '-- ms'}
                        </span>
                      </div>
                    ))}
                  </div>
                </button>

                {/* Shadow Bankroll & Kelly Exposure Card (v8 Risk-Parity 1.25% Core Cap) */}
                <button
                  type="button"
                  onClick={() => setActiveTab('connections')}
                  className="bento-card flex cursor-pointer flex-col justify-between gap-4 p-5 text-left"
                >
                  <div className="w-full">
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
                    {peakBankroll != null && (
                      <div className="tabular-nums mt-0.5 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                        當日峰值 ${peakBankroll.toFixed(2)}（peak-to-trough 基準）
                      </div>
                    )}
                  </div>

                  <div className="flex w-full flex-col gap-2.5">
                    {(() => {
                      const capPct = Math.max(0, Math.min(100, exposurePct * 100));
                      const availPct = 100 - capPct;
                      return (
                        <>
                          <div className="flex h-[6px] w-full overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.08]">
                            <div
                              className="h-full bg-[#3B82F6] transition-all duration-300"
                              style={{ width: bankroll != null ? `${availPct.toFixed(2)}%` : '0%' }}
                            />
                            <div
                              className="h-full bg-[#94A3B8] transition-all duration-300 dark:bg-[#64748B]"
                              style={{ width: bankroll != null ? `${capPct.toFixed(2)}%` : '0%' }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
                              可用 {availableUsd != null ? `$${availableUsd.toFixed(2)}` : '--'}
                            </span>
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <span className="h-2 w-2 rounded-full bg-[#94A3B8] dark:bg-[#64748B]" />
                              上限 {capPct.toFixed(2)}% {exposureUsd != null ? `$${exposureUsd.toFixed(2)}` : '--'}
                            </span>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </button>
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
                  <div className="flex flex-col items-center justify-center gap-1 px-1 text-center">
                    <span className="tabular-nums text-[28px] font-bold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white">
                      {blockedSignals ?? '--'}
                    </span>
                    <span className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                      軟封禁 / 熔斷
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center gap-1">
                    <span
                      className={`tabular-nums text-[28px] font-bold leading-tight tracking-[-0.025em] ${
                        dailyDrawdownPct == null
                          ? 'text-slate-900 dark:text-white'
                          : dailyDrawdownPct >= cfg.watchdog_max_daily_drawdown_pct * 85
                            ? 'text-rose-500 dark:text-rose-400'
                            : dailyDrawdownPct >= cfg.watchdog_max_daily_drawdown_pct * 55
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-slate-900 dark:text-white'
                      }`}
                    >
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
                  <div className="flex w-full items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      <Layers className="h-3.5 w-3.5" strokeWidth={1.9} />
                      方案 C 狀態桶（6 個分類）
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-slate-400 dark:text-[#8B92A5]"
                      strokeWidth={1.8}
                    />
                  </div>

                  <div className="flex w-full flex-wrap items-end justify-between gap-2">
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

              {/* Row 4.5: Live Realistic Execution Latency & Network Health */}
              <LatencyHealthCard
                executionLatency={liveData?.execution_latency}
                feedHealth={liveData?.feed_health}
                evalLatencyUs={liveData?.eval_latency_us}
              />

              {/* Row 5: Full Width Real-Sampled Probability Trend Chart */}
              <section aria-label="即時勝率趨勢">
                <div className="bento-card flex flex-col gap-3 overflow-hidden pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                        {activeAssetUpper} 5m 模型勝率趨勢（
                        {cfg.pricing_dist === 'normal'
                          ? 'Normal'
                          : `${cfg.student_t_scale_mode === 'iqr' ? 'IQR 對齊' : '方差對齊'} Student-t`}{' '}
                        ·{' '}
                        {cfg.vol_model === 'short_term'
                          ? '短窗波動'
                          : cfg.har_rv_floor
                            ? 'HAR-RV'
                            : cfg.vol_model || '短窗波動'}{' '}
                        · TWAP60）
                      </h2>
                      <span className="rounded-full bg-slate-900/[0.05] px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-white/[0.06] dark:text-[#8B92A5]">
                        {trendData.length} 個真實採樣
                      </span>
                    </div>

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
                    isPaused={!isPollingActive}
                    seriesALabel="看漲 (UP)"
                    seriesBLabel="看跌 (DOWN)"
                    unit="%"
                  />
                </div>
              </section>
            </div>
          ) : activeTab === 'connections' ? (
            <ShadowPaperPanel
              key={apiBase}
              apiBase={apiBase}
              data={liveData}
              error={apiError}
              loading={apiLoading}
              liveSync={liveSync}
              lastUpdatedTs={lastUpdatedTs}
              onSaveApiBase={handleSaveApiBase}
              onRefresh={() => fetchPaperSnapshot(apiBase)}
              onToggleLiveSync={handleToggleLiveSync}
              wdToggling={wdToggling}
              wdToggleFeedback={wdToggleFeedback}
              onToggleWatchdog={(next) => {
                void handleToggleWatchdog(next);
              }}
            />
          ) : activeTab === 'proxies' ? (
            <div className="flex flex-col gap-4">
              <div className="bento-card flex flex-col items-start justify-between gap-3 p-5 sm:flex-row">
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
                    onClick={() => handleToggleLiveSync(true)}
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

                  {/* Mobile Stacked Cards (iOS 27 friendly, no horizontal scroll) */}
                  <div className="flex flex-col gap-2.5 md:hidden">
                    {liveBuckets.map((b) => {
                      const pct = Math.max(0, Math.min(100, Math.round(b.w_k * 100)));
                      const barCls =
                        b.state === 'ALLOW'
                          ? 'bg-[#10B981]'
                          : b.state === 'THROTTLE'
                            ? 'bg-amber-500'
                            : 'bg-rose-500';
                      return (
                        <div key={b.bucket_id} className="bento-subcard flex flex-col gap-2.5 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                                {b.bucket_id}
                              </div>
                              <div className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                                波動 {b.vol_regime || '--'} · 時間 {b.time_regime || '--'}
                              </div>
                            </div>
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
                          </div>

                          <div className="flex items-center gap-2.5 tabular-nums">
                            <span className="w-16 text-[12px] font-semibold text-slate-900 dark:text-white">
                              W_k {b.w_k.toFixed(2)}
                            </span>
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.1]">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${barCls}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                              Edge {(b.min_edge_k * 100).toFixed(2)}%
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                            <span>樣本 {b.sample_count} / 探針 {b.probe_count ?? 0}</span>
                            <span>
                              逆向 {b.adverse_count ?? 0} · 連勝探針 {b.consecutive_pos_probes ?? 0}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[680px] text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-slate-900/[0.08] text-slate-500 dark:border-white/[0.06] dark:text-[#8B92A5]">
                          <th className="py-2.5 font-medium">桶 ID</th>
                          <th className="py-2.5 font-medium">波動 / 時間</th>
                          <th className="py-2.5 font-medium">W_k 信任進度</th>
                          <th className="py-2.5 font-medium">狀態</th>
                          <th className="py-2.5 font-medium">有效 Min_Edge</th>
                          <th className="py-2.5 font-medium">樣本 / 探針</th>
                          <th className="py-2.5 font-medium">逆向 / 連勝探針</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/[0.05] tabular-nums dark:divide-white/[0.05]">
                        {liveBuckets.map((b) => {
                          const pct = Math.max(0, Math.min(100, Math.round(b.w_k * 100)));
                          const barCls =
                            b.state === 'ALLOW'
                              ? 'bg-[#10B981]'
                              : b.state === 'THROTTLE'
                                ? 'bg-amber-500'
                                : 'bg-rose-500';
                          return (
                            <tr key={b.bucket_id}>
                              <td className="py-3 font-medium">{b.bucket_id}</td>
                              <td className="py-3 text-slate-500 dark:text-[#8B92A5]">
                                {b.vol_regime || '--'} / {b.time_regime || '--'}
                              </td>
                              <td className="py-3">
                                <div className="flex items-center gap-2.5">
                                  <span className="w-9 font-semibold">{b.w_k.toFixed(2)}</span>
                                  <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.1]">
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${barCls}`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td className="py-3">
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
                              <td className="py-3">{(b.min_edge_k * 100).toFixed(2)}%</td>
                              <td className="py-3">
                                {b.sample_count} / {b.probe_count ?? 0}
                              </td>
                              <td className="py-3 text-slate-500 dark:text-[#8B92A5]">
                                {b.adverse_count ?? 0} / {b.consecutive_pos_probes ?? 0}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'config' ? (
            <div className="flex flex-col gap-4">
              {/* Live Hard Watchdog Runtime Switch Card */}
              <div className="bento-card flex flex-col gap-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        !wd || !wdEnabled
                          ? 'bg-slate-900/[0.06] text-slate-400 dark:bg-white/[0.08]'
                          : wdLocked
                            ? 'bg-rose-500 text-white shadow-[0_0_12px_rgba(244,63,94,0.35)]'
                            : 'bg-[#10B981] text-white shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                      }`}
                    >
                      <Shield className="h-[18px] w-[18px]" strokeWidth={2} />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">
                          Hard Watchdog 熔斷開關
                        </h2>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            !wd
                              ? 'bg-slate-900/[0.06] text-slate-500 dark:bg-white/[0.08] dark:text-[#9CA3AF]'
                              : !wdEnabled
                                ? 'bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.08] dark:text-[#CBD5E1]'
                                : wdLocked
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                  : 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                          }`}
                        >
                          {!wd
                            ? '後端未連線'
                            : wdToggling
                              ? '切換中...'
                              : !wdEnabled
                                ? '已停用（不鎖倉）'
                                : wdLocked
                                  ? '已觸發熔斷'
                                  : '保護中'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[12px] text-slate-500 dark:text-[#8B92A5]">
                        即時寫入後端 SQLite 並跨重啟生效（不重置帳本、保留當日回撤與連虧統計）。停用時方案 C 不會被
                        {' '}
                        <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 text-[11px] dark:bg-white/[0.08]">
                          BLOCKED_WATCHDOG
                        </code>
                        {' '}
                        攔截；開啟時上限為當日峰值回撤 ≥ {(cfg.watchdog_max_daily_drawdown_pct * 100).toFixed(1)}% 或連虧 ≥{' '}
                        {wd?.max_consec_losses ?? cfg.watchdog_max_consec_losses} 輪。
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[12.5px] font-semibold text-slate-600 dark:text-[#CBD5E1]">
                      {wdEnabled ? '已開啟' : '已關閉'}
                    </span>
                    <ToggleSwitch
                      checked={Boolean(wd && wdEnabled)}
                      disabled={!wd || wdToggling}
                      onChange={(next) => {
                        void handleToggleWatchdog(next);
                      }}
                      ariaLabel="開關 Hard Watchdog 熔斷保護"
                      size="md"
                    />
                  </div>
                </div>
                {wd && (
                  <div className="tabular-nums flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                    <span>
                      當日連虧：{wd.consecutive_losses} / {wd.max_consec_losses ?? cfg.watchdog_max_consec_losses}
                    </span>
                    <span>當日回撤：{(wd.daily_drawdown_pct * 100).toFixed(2)}%</span>
                    {typeof wd.daily_peak_bankroll === 'number' && wd.daily_peak_bankroll > 0 && (
                      <span>當日峰值：${wd.daily_peak_bankroll.toFixed(2)}</span>
                    )}
                    {wd.enabled_overridden && (
                      <span className="text-[#2563EB] dark:text-[#60A5FA]">
                        已由前端手動覆寫（重啟保留）
                      </span>
                    )}
                  </div>
                )}
                {wdToggleFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3.5 py-2 text-[12px] font-medium ${
                      wdToggleFeedback.kind === 'error'
                        ? 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                        : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {wdToggleFeedback.text}
                  </div>
                )}
              </div>

              <DiscordSettingsPanel
                key={apiBase}
                apiBase={apiBase}
                onUpdateApiBase={handleSaveApiBase}
                notifications={liveData?.notifications}
                backendConnected={Boolean(liveData)}
                onRefreshLive={() => {
                  if (apiBase) {
                    void fetchPaperSnapshot(apiBase);
                  }
                }}
              />

              <div className="bento-card flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-[13px] text-slate-500 dark:text-[#8B92A5]">
                <span>
                  以下參數對應{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    方案 C（{allAssetsLabel} 5m · Fee {formatFeePct(activeFeeRate)} · {backendVersion ?? 'plan-c-v12.5-twap-lock-4asset'}）
                  </strong>
                  ；方案 B 為無軟封禁對照、Maker 為{cfg.maker_enabled === false ? '已停用之歷史' : '加固 Post-Only 掛單'}對照。
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                    !liveData
                      ? 'bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.08] dark:text-[#CBD5E1]'
                      : hasLiveConfig
                        ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                        : 'bg-amber-500/[0.15] text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {!liveData
                    ? '未連線（顯示 v12.5 4幣預設）'
                    : hasLiveConfig
                      ? `已即時同步 active_config · ${backendEpoch ?? 'live'}`
                      : `已連線 ${backendVersion ?? ''}（待部署 active_config，暫顯示預設）`}
                </span>
              </div>

              {[
                {
                  title: '定價模型、對齊 +5s TWAP60 與波動率',
                  items: [
                    [
                      '目標市場與動態費率',
                      `${allAssetsLabel}-UpDown-5m · Taker 費率 ${formatFeePct(activeFeeRate)} × p(1−p)`,
                    ],
                    [
                      '開盤基準價 K',
                      isModernTwapBackend(backendVersion)
                        ? `50/50 Binance USDT+USDC 本地 TWAP60 [t-64..t-5]（對齊 Chainlink +5s）`
                        : '同座標 CEX 本地 TWAP60（免除 Chainlink 座標基差偏移）',
                    ],
                    [
                      '定價分佈',
                      cfg.pricing_dist === 'normal'
                        ? 'Normal 正態分佈（TWAP60 尾盤校準）'
                        : `Student-t ν = ${cfg.student_t_df.toFixed(1)} · ${cfg.student_t_scale_mode === 'iqr' ? 'IQR 75 分位匹配' : '方差匹配'}`,
                    ],
                    [
                      '波動率估算模式',
                      cfg.vol_model === 'short_term'
                        ? `短窗波動 σ-short（下限 ${((cfg.sigma_min ?? 0.000025) * 10000).toFixed(2)} bps）`
                        : cfg.har_rv_floor
                          ? '防倒拖 HAR-RV 下限（max(HAR, 10m, fast)）'
                          : cfg.vol_model || '無偏多週期 15s/60s 波動率',
                    ],
                    [
                      '預言機安全墊下限',
                      `$${cfg.oracle_noise_usd.toFixed(2)} / ${cfg.oracle_noise_bps.toFixed(2)} bps`,
                    ],
                    [
                      '現貨合成與波動驟升保護',
                      `${isModernTwapBackend(backendVersion) ? '50/50 BN USDT+USDC 慢基差' : '70/30 去基差 BN/CB'} · VOL_SHOCK > ${cfg.vol_shock_ratio_max.toFixed(1)}× 暫停開倉`,
                    ],
                    [
                      '市場先驗收縮 α',
                      `${cfg.market_prior_alpha.toFixed(2)} × 模型 + ${(1 - cfg.market_prior_alpha).toFixed(2)} × 盤口中價${cfg.market_prior_mode ? ` (${cfg.market_prior_mode})` : ''}`,
                    ],
                  ],
                },
                {
                  title: '進場過濾、邊際門檻與等風險定倉（Risk-Parity）',
                  items: [
                    [
                      'Late-Window 與高價保護',
                      `T ∈ [${Math.round(cfg.window_min_secs)}s, ${Math.round(cfg.window_max_secs)}s]（≤15s 禁倉；≥$0.82 須 T ≤ ${Math.round(cfg.high_price_max_secs)}s）`,
                    ],
                    [
                      '目標價格區間',
                      `$${cfg.price_min.toFixed(2)} – $${cfg.price_max.toFixed(2)}（訊號與延遲成交雙重鎖定）`,
                    ],
                    [
                      '防接飛刀、確認與 Perp 護欄',
                      `2s 跌 >${(cfg.max_ask_drop_2s * 100).toFixed(0)}¢ · 確認 ${((cfg.entry_confirm_secs ?? 1.0)).toFixed(1)}s · 價差≤${((cfg.max_entry_spread ?? 0.06) * 100).toFixed(0)}¢ · Perp 護欄${cfg.perp_guard_enabled === false ? '關閉' : '啟用'} · 偏離>${(cfg.max_model_market_divergence * 100).toFixed(0)}%跳過`,
                    ],
                    [
                      '邊際與 ROI 門檻',
                      `≤60s EV ≥ ${(cfg.base_edge * 100).toFixed(1)}%${cfg.pre_twap_min_edge != null ? ` · >60s ≥ ${(cfg.pre_twap_min_edge * 100).toFixed(1)}%` : ''} · <$0.65 ≥ ${(cfg.value_min_edge * 100).toFixed(1)}% · ROI ${cfg.min_roi_pct > 0 ? `≥ ${(cfg.min_roi_pct * 100).toFixed(1)}%` : '關閉'}`,
                    ],
                    [
                      '等風險與同燭台曝險上限',
                      `${cfg.kelly_multiplier.toFixed(2)}×f* · 單幣 ${(cfg.max_exposure_pct * 100).toFixed(2)}% / 同燭 ${( (cfg.max_bucket_exposure_pct ?? cfg.max_exposure_pct) * 100).toFixed(2)}%${cfg.max_trades_per_bucket != null ? ` · 最多 ${cfg.max_trades_per_bucket} 單/5m燭台` : ''}`,
                    ],
                    [
                      'Taker 雙向滑點防線',
                      `延遲後禁向下插針 >${(cfg.max_adverse_fill_drop * 100).toFixed(0)}¢ · 禁向上追高 >${(cfg.max_adverse_fill_slippage * 100).toFixed(0)}¢`,
                    ],
                  ],
                },
                {
                  title: '三段式延遲、Post-Only Maker、護欄與帳本紀元',
                  items: [
                    [
                      '三段式執行延遲模擬',
                      `簽 ${cfg.sign_latency_min_ms}–${cfg.sign_latency_max_ms}ms ＋ 送/RTT ＋ 排 ${cfg.queue_latency_min_ms}–${cfg.queue_latency_max_ms}ms（總計 ${cfg.latency_min_ms}–${cfg.latency_max_ms}ms）`,
                    ],
                    [
                      '長尾尖峰與 CLOB 探針',
                      `${(cfg.tail_spike_prob * 100).toFixed(0)}% 機率 +${cfg.tail_spike_min_ms}–${cfg.tail_spike_max_ms}ms · GET /time 探針 ${cfg.clob_rtt_probe_enabled ? '啟用' : '關閉'}`,
                    ],
                    [
                      '加固 Post-Only Maker',
                      cfg.maker_enabled === false
                        ? '已停用（保留 SQLite 歷史紀錄；不產生新報價或延遲雜訊）'
                        : `0%費＋${(cfg.maker_rebate_rate * 100).toFixed(0)}%返佣 · ${cfg.maker_two_sided ? '雙邊做市' : '單邊'} · 價差≥${Math.round((cfg.maker_min_spread ?? 0.04) * 100)}¢ · 固定 ${cfg.maker_lot_shares ?? 3} 份 · T≤${Math.round(cfg.maker_max_secs)}s · $${(cfg.maker_price_min ?? 0.15).toFixed(2)}–$${cfg.maker_price_max.toFixed(2)}`,
                    ],
                    [
                      'Bandit 獎懲與歸因',
                      '3s/10s Markout · 逆向 -0.20 / 潔淨勝單 +0.10 · WIN_WITH_ADVERSE 不扣分',
                    ],
                    [
                      'Hard Watchdog（持久化＋冷卻重置）',
                      !wdEnabled
                        ? '已停用（不鎖倉；可隨時於上方開關恢復，當日回撤與連虧統計持續記錄）'
                        : `已啟用 · 當日峰值回撤 ≥ ${(cfg.watchdog_max_daily_drawdown_pct * 100).toFixed(1)}%（鎖至次日 UTC）或連虧 ≥ ${cfg.watchdog_max_consec_losses} 輪（冷卻 ${cfg.watchdog_consec_cooldown_mins ?? 60}m 自動重置）`,
                    ],
                    [
                      '帳本重置紀元',
                      `LEDGER_EPOCH = ${backendEpoch ?? 'v12-5-20270102'}`,
                    ],
                  ],
                },
              ].map((group) => (
                <div key={group.title} className="flex flex-col gap-2.5">
                  <h3 className="px-1 text-[13px] font-semibold text-slate-600 dark:text-[#CBD5E1]">
                    {group.title}
                  </h3>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {group.items.map(([k, v]) => (
                      <div key={k} className="bento-card flex items-center justify-between gap-3 p-4 sm:p-5">
                        <span className="text-[13px] text-slate-500 dark:text-[#8B92A5]">{k}</span>
                        <span className="tabular-nums text-right text-[13px] font-semibold text-slate-900 dark:text-white">
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {(() => {
                const calCmd =
                  'python3 scripts/calibrate_platt.py --db /data/shadow.db --ticks-dir /data/raw --method temp --min-samples 200 --out /data/calibration.json';
                const diagCmd = 'python3 scripts/diagnose_windows.py --db /data/shadow.db';
                return (
                  <>
                    <div className="bento-card flex flex-col gap-3 p-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
                          Python 離線 Walk-Forward 校準指令（v8）
                        </h2>
                        <button
                          type="button"
                          onClick={() => handleCopyCmd('cal', calCmd)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-900/[0.08] px-2.5 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-900/[0.05] dark:border-white/[0.08] dark:text-[#CBD5E1] dark:hover:bg-white/[0.06]"
                        >
                          {copiedCmd === 'cal' ? (
                            <span className="inline-flex items-center gap-1 text-[#059669] dark:text-[#34D399]">
                              <Check className="h-3.5 w-3.5" />
                              已複製
                            </span>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              複製
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[13px] text-slate-500 dark:text-[#8B92A5]">
                        改用全窗口 <code className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 dark:bg-white/[0.08]">ticks_*.jsonl</code> 樣本消除選擇偏誤並按窗口去重（樣本 ≥ 200），嚴格採時間順序 <strong className="text-slate-700 dark:text-[#E5E7EB]">80/20 Walk-Forward OOS Brier</strong> 閘門；無改善會拒絕覆寫 <code className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 dark:bg-white/[0.08]">calibration.json</code>：
                      </p>
                      <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-[12.5px] text-slate-100 dark:bg-[#0B0D13]">
                        {calCmd}
                      </pre>
                      <p className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                        提示：樣本數足夠大時可改用 <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">--method platt</code>；不加 <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">--ticks-dir</code> 則自動按 <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">(window_id, direction)</code> 去重並優先取未經 Bandit 截斷嘅 <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">plan_b</code> 成交。
                      </p>
                    </div>

                    <div className="bento-card flex flex-col gap-3 p-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
                          唯讀離線診斷報表（diagnose_windows.py）
                        </h2>
                        <button
                          type="button"
                          onClick={() => handleCopyCmd('diag', diagCmd)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-900/[0.08] px-2.5 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-900/[0.05] dark:border-white/[0.08] dark:text-[#CBD5E1] dark:hover:bg-white/[0.06]"
                        >
                          {copiedCmd === 'diag' ? (
                            <span className="inline-flex items-center gap-1 text-[#059669] dark:text-[#34D399]">
                              <Check className="h-3.5 w-3.5" />
                              已複製
                            </span>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              複製
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[13px] text-slate-500 dark:text-[#8B92A5]">
                        唯讀檢視本地 TWAP60 vs 官方結算吻合率、三個歷史價格帶（<code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">[0.15,0.40)</code> / <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">[0.40,0.70)</code> / <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">[0.70,0.94]</code>；v5 已收窄至 <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">[$0.55,$0.94]</code>）勝率與損益、以及 <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 dark:bg-white/[0.08]">BLOCKED_SOFT_BAN</code> / 滑點跳過分佈：
                      </p>
                      <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-[12.5px] text-slate-100 dark:bg-[#0B0D13]">
                        {diagCmd}
                      </pre>
                    </div>
                  </>
                );
              })()}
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
