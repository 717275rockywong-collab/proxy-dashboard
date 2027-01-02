import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  GitCompareArrows,
  Link2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { PaperPayload, RecentTradeRow } from '../types/paper';
import {
  getSavedAdminTokenForBase,
  isAllowedBackendUrl,
} from '../utils/auth';
import {
  fmtFixed,
  formatSignedPct,
  formatSignedUsd,
  parseBackendMajorVersion,
} from '../utils/format';
import { ToggleSwitch } from './ToggleSwitch';

export interface ShadowPaperPanelProps {
  apiBase: string;
  data: PaperPayload | null;
  error: string | null;
  loading: boolean;
  liveSync: boolean;
  lastUpdatedTs: number | null;
  onSaveApiBase: (url: string) => void;
  onRefresh: () => void;
  onToggleLiveSync: (enabled: boolean) => void;
  wdToggling?: boolean;
  wdToggleFeedback?: { kind: 'success' | 'error'; text: string } | null;
  onToggleWatchdog?: (enabled: boolean) => void;
}

interface TradeSignalGroup {
  key: string;
  window_id: string;
  direction: string;
  bucket_id: string;
  signal_ts: number;
  rows: RecentTradeRow[];
  hasPlanC: boolean;
  hasPlanB: boolean;
  hasProbe: boolean;
}

const LEDGER_ORDER: Record<string, number> = {
  plan_c: 0,
  plan_b: 1,
  probe: 2,
  maker: 3,
};

const LEDGER_META: Record<string, { label: string; className: string }> = {
  plan_c: {
    label: '方案 C · 主帳本',
    className:
      'bg-[#3B82F6]/[0.14] text-[#2563EB] ring-1 ring-[#3B82F6]/25 dark:bg-[#3B82F6]/[0.18] dark:text-[#60A5FA] dark:ring-[#3B82F6]/30',
  },
  plan_b: {
    label: '方案 B · 對照帳本',
    className:
      'bg-slate-900/[0.06] text-slate-600 ring-1 ring-slate-900/10 dark:bg-white/[0.07] dark:text-[#CBD5E1] dark:ring-white/10',
  },
  probe: {
    label: '純探針 · 攔截追蹤',
    className:
      'bg-amber-500/[0.14] text-amber-700 ring-1 ring-amber-500/25 dark:bg-amber-500/[0.14] dark:text-amber-300 dark:ring-amber-500/25',
  },
  maker: {
    label: 'Maker · Post-Only 掛單',
    className:
      'bg-[#14B8A6]/[0.14] text-[#0D9488] ring-1 ring-[#14B8A6]/25 dark:bg-[#14B8A6]/[0.16] dark:text-[#2DD4BF] dark:ring-[#14B8A6]/30',
  },
};

function groupTradesBySignal(rows: RecentTradeRow[]): TradeSignalGroup[] {
  const sorted = [...rows].sort((a, b) => b.signal_ts - a.signal_ts);
  const groups: TradeSignalGroup[] = [];

  for (const row of sorted) {
    const existing = groups.find(
      (g) =>
        g.window_id === row.window_id &&
        g.direction === row.direction &&
        Math.abs(g.signal_ts - row.signal_ts) < 0.5
    );
    if (existing) {
      existing.rows.push(row);
      existing.signal_ts = Math.max(existing.signal_ts, row.signal_ts);
    } else {
      groups.push({
        key: `${row.window_id}-${row.direction}-${Math.round(row.signal_ts * 1000)}`,
        window_id: row.window_id,
        direction: row.direction,
        bucket_id: row.bucket_id,
        signal_ts: row.signal_ts,
        rows: [row],
        hasPlanC: false,
        hasPlanB: false,
        hasProbe: false,
      });
    }
  }

  for (const g of groups) {
    g.rows.sort(
      (a, b) => (LEDGER_ORDER[a.ledger_type] ?? 9) - (LEDGER_ORDER[b.ledger_type] ?? 9)
    );
    g.hasPlanC = g.rows.some((r) => r.ledger_type === 'plan_c');
    g.hasPlanB = g.rows.some((r) => r.ledger_type === 'plan_b');
    g.hasProbe = g.rows.some((r) => r.ledger_type === 'probe');
  }

  return groups;
}

function getGroupRelationLabel(group: TradeSignalGroup): string {
  const distinctLedgers = new Set(group.rows.map((r) => r.ledger_type)).size;
  if (group.hasPlanC && group.hasPlanB && group.hasProbe) {
    return '同一筆模擬 · 三個帳本（方案 C／方案 B／純探針）';
  }
  if (group.hasPlanC && group.hasPlanB) {
    return '同一筆模擬 · 兩個帳本（方案 C＋方案 B）';
  }
  if (group.hasPlanC && group.hasProbe) {
    return '同一筆模擬 · 兩個帳本（方案 C＋純探針）';
  }
  if (group.hasPlanB && group.hasProbe) {
    return '同一筆模擬 · 兩個帳本（方案 B＋純探針）';
  }
  if (distinctLedgers === 1 && group.rows[0]) {
    if (group.rows[0].ledger_type === 'plan_c') return '方案 C 主帳本';
    if (group.rows[0].ledger_type === 'plan_b') return '方案 B 對照帳本';
    if (group.rows[0].ledger_type === 'probe') return '純探針紀錄';
    if (group.rows[0].ledger_type === 'maker') return 'Maker Post-Only 對照';
  }
  return `同一筆模擬 · ${group.rows.length} 筆紀錄`;
}

function formatSignalTime(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '--';
  return new Date(ts * 1000).toLocaleString('zh-Hant', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatHktTimestamp(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ts * 1000));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

function formatHktDateStamp(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}${get('month')}${get('day')}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value == null) return '';
  let str = String(value);
  if (
    typeof value === 'string' &&
    /^[=+\-@\t\r]/.test(str) &&
    !/^-?\d+(?:\.\d+)?$/.test(str)
  ) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvFilename(
  epoch: string | undefined,
  scope: string,
  asset?: string
): string {
  const safeAsset = (asset || 'eth').toLowerCase().replace(/[^a-z0-9]/g, '');
  const safeEpoch = (epoch || 'shadow').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeScope = scope.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `pm-${safeAsset}5m-${safeEpoch}-${safeScope}-${formatHktDateStamp()}.csv`;
}

function downloadTradesCsv(rows: RecentTradeRow[], filename: string): void {
  if (rows.length === 0) return;
  const headers = [
    '時間(HKT)',
    '紀錄ID',
    '帳本',
    '窗口ID',
    '方向',
    '狀態桶',
    '成交狀態',
    '訊號賣一/限價($)',
    '成交均價($)',
    '模型勝率(%)',
    '成交時勝率(%)',
    '訊號EV(%)',
    '滑點($)',
    '手續費($)',
    '份數',
    '金額($)',
    '淨損益($)',
    '歸因',
    '跳過/取消原因',
    '執行延遲(ms)',
  ];
  const csvNum = (v: number | null | undefined, digits: number, scale = 1): number | string =>
    typeof v === 'number' && Number.isFinite(v) ? Number((v * scale).toFixed(digits)) : '';
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(
      [
        formatHktTimestamp(row.signal_ts),
        row.trade_uid,
        row.ledger_type,
        row.window_id,
        row.direction,
        row.bucket_id,
        row.fill_status,
        csvNum(row.best_ask_at_sig, 4),
        csvNum(row.fill_price_vwap, 4),
        csvNum(row.p_true, 2, 100),
        csvNum(row.p_true_at_fill, 2, 100),
        csvNum(row.ev_at_sig, 2, 100),
        csvNum(row.realized_slippage, 4),
        csvNum(row.taker_fee, 5),
        csvNum(row.shares, 4),
        csvNum(row.notional_usd, 4),
        csvNum(row.net_pnl, 4),
        row.attribution ?? '',
        row.skip_reason ?? '',
        typeof row.latency_ms === 'number' && Number.isFinite(row.latency_ms)
          ? row.latency_ms
          : '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getFillBadgeMeta(status: string): { label: string; className: string } {
  if (status === 'FILLED') {
    return {
      label: 'FILLED · 成交',
      className: 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]',
    };
  }
  if (status === 'BLOCKED_SOFT_BAN') {
    return {
      label: 'BLOCKED_SOFT_BAN · 軟封禁',
      className: 'bg-fuchsia-500/[0.14] text-fuchsia-700 dark:text-fuchsia-300',
    };
  }
  if (status === 'BLOCKED_WATCHDOG') {
    return {
      label: 'BLOCKED_WATCHDOG · 熔斷',
      className: 'bg-rose-500/[0.14] text-rose-600 dark:text-rose-400',
    };
  }
  if (status.includes('MISSED') || status.includes('SKIP')) {
    return {
      label: `${status} · 滑點/未成交`,
      className: 'bg-amber-500/[0.15] text-amber-700 dark:text-amber-300',
    };
  }
  return {
    label: status,
    className: 'bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.08] dark:text-[#CBD5E1]',
  };
}

function getAttributionMeta(
  attr?: string | null,
  fillStatus?: string
): { label: string; className: string } {
  if (fillStatus && fillStatus !== 'FILLED') {
    return { label: '--', className: 'text-slate-400 dark:text-[#8B92A5]' };
  }
  if (!attr || attr === 'N/A') {
    return { label: '--', className: 'text-slate-400 dark:text-[#8B92A5]' };
  }
  if (attr === 'CLEAN_WIN') {
    return { label: 'CLEAN_WIN', className: 'text-[#059669] dark:text-[#34D399] font-medium' };
  }
  if (attr === 'WIN_WITH_ADVERSE') {
    return {
      label: 'WIN_WITH_ADVERSE（不扣 W_k）',
      className: 'text-amber-600 dark:text-amber-300 font-medium',
    };
  }
  if (attr === 'ADVERSE_SELECTION') {
    return {
      label: 'ADVERSE_SELECTION（罰 -0.20）',
      className: 'text-rose-500 dark:text-rose-400 font-medium',
    };
  }
  return { label: attr, className: 'text-slate-500 dark:text-[#8B92A5]' };
}

function getEvalStatusMeta(
  reason: string,
  highPriceMaxSecs = 60,
  minRoiPct = 0
): { hint: string; className: string } {
  if (reason.startsWith('VOL_SHOCK_PAUSE')) {
    return {
      hint: '短期波動驟升，暫停新開倉',
      className:
        'bg-rose-500/[0.14] text-rose-600 ring-1 ring-rose-500/25 dark:text-rose-300',
    };
  }
  if (reason.includes('ASK_CRASHING_2S') || reason.includes('PERP_')) {
    return {
      hint: '盤口急跌 / Perp 前瞻護欄攔截',
      className:
        'bg-rose-500/[0.14] text-rose-600 ring-1 ring-rose-500/25 dark:text-rose-300',
    };
  }
  if (reason.includes('BUCKET_TRADE_LIMIT') || reason.includes('CONCURRENT_BUCKET_CAP')) {
    return {
      hint: '同一 5m 燭台已達單筆/曝險上限（防相關連爆倉）',
      className:
        'bg-amber-500/[0.15] text-amber-700 ring-1 ring-amber-500/25 dark:text-amber-300',
    };
  }
  if (reason.includes('SPREAD_TOO_WIDE') || reason.includes('OBI_')) {
    return {
      hint: '盤口價差過寬或買賣失衡，暫停進場',
      className:
        'bg-amber-500/[0.15] text-amber-700 ring-1 ring-amber-500/25 dark:text-amber-300',
    };
  }
  if (reason.includes('EDGE_CONFIRMING')) {
    return {
      hint: '邊際持續確認中，等待穩定訊號',
      className:
        'bg-[#3B82F6]/[0.12] text-[#2563EB] dark:text-[#60A5FA]',
    };
  }
  if (reason.includes('DIVERGENCE')) {
    return {
      hint: '模型與盤口極端背離，Fail-Closed 跳過',
      className:
        'bg-amber-500/[0.15] text-amber-700 ring-1 ring-amber-500/25 dark:text-amber-300',
    };
  }
  if (reason.startsWith('WAITING_OFFICIAL_PRICE_TO_BEAT')) {
    return {
      hint: '等待 Gamma 官方 Chainlink 開盤價，Fail-Closed 暫不入場',
      className:
        'bg-amber-500/[0.15] text-amber-700 ring-1 ring-amber-500/25 dark:text-amber-300',
    };
  }
  if (reason.includes('HIGH_PX_')) {
    return {
      hint: `≥$0.82 高負偏態合約需等剩餘 ≤${Math.round(highPriceMaxSecs)}s 先准進場`,
      className:
        'bg-amber-500/[0.15] text-amber-700 ring-1 ring-amber-500/25 dark:text-amber-300',
    };
  }
  if (reason.startsWith('STRIKE_K_UNVERIFIED')) {
    return {
      hint: '開盤基準價屬 Fallback，Fail-Closed 跳過',
      className:
        'bg-amber-500/[0.15] text-amber-700 ring-1 ring-amber-500/25 dark:text-amber-300',
    };
  }
  if (reason.startsWith('FEED_')) {
    return {
      hint: '行情源異常，Fail-Closed 暫停',
      className:
        'bg-rose-500/[0.14] text-rose-600 ring-1 ring-rose-500/25 dark:text-rose-300',
    };
  }
  if (reason.startsWith('SIGNAL_')) {
    return {
      hint: '通過邊際與 ROI 門檻，觸發候選訊號',
      className:
        'bg-[#10B981]/[0.14] text-[#059669] ring-1 ring-[#10B981]/25 dark:text-[#34D399]',
    };
  }
  if (reason.includes('BELOW_EDGE')) {
    return {
      hint:
        minRoiPct > 0
          ? `淨 EV 未過邊際或 ROI ≥ ${(minRoiPct * 100).toFixed(1)}% 門檻`
          : '淨 EV 未過分價位邊際門檻',
      className:
        'bg-[#3B82F6]/[0.12] text-[#2563EB] dark:text-[#60A5FA]',
    };
  }
  if (reason.startsWith('NO_ENTRY_FINAL_15S')) {
    return {
      hint: '最後 15 秒強制禁開倉',
      className: 'bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.08] dark:text-[#CBD5E1]',
    };
  }
  return {
    hint: '',
    className: 'bg-[#3B82F6]/[0.12] text-[#2563EB] dark:text-[#60A5FA]',
  };
}

export function ShadowPaperPanel({
  apiBase,
  data,
  error,
  loading,
  liveSync,
  lastUpdatedTs,
  onSaveApiBase,
  onRefresh,
  onToggleLiveSync,
  wdToggling = false,
  wdToggleFeedback = null,
  onToggleWatchdog,
}: ShadowPaperPanelProps) {
  const [draftUrl, setDraftUrl] = useState<string>(apiBase);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [tradeFilter, setTradeFilter] = useState<'all' | 'filled' | 'blocked' | 'plan_c'>('all');
  const [wdResetting, setWdResetting] = useState(false);
  const [wdResetMsg, setWdResetMsg] = useState<string | null>(null);
  const wdResetAbortRef = useRef<AbortController | null>(null);
  const wdResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (wdResetTimerRef.current != null) {
        window.clearTimeout(wdResetTimerRef.current);
      }
      wdResetAbortRef.current?.abort();
    };
  }, []);

  const wdCooldownLeftMins = useMemo(() => {
    const wd = data?.watchdog;
    if (!wd?.kill_switch_active) return null;
    const isConsec =
      wd.trigger_kind === 'CONSECUTIVE_LOSSES' ||
      Boolean(wd.trigger_reason?.startsWith('CONSECUTIVE_LOSSES_LIMIT'));
    const cdMins = wd.consec_cooldown_mins ?? data?.active_config?.watchdog_consec_cooldown_mins ?? 0;
    if (
      !isConsec ||
      !Number.isFinite(cdMins) ||
      cdMins <= 0 ||
      typeof wd.triggered_at_ts !== 'number' ||
      !Number.isFinite(wd.triggered_at_ts) ||
      typeof lastUpdatedTs !== 'number' ||
      !Number.isFinite(lastUpdatedTs)
    ) {
      return null;
    }
    const elapsedSecs = lastUpdatedTs / 1000 - wd.triggered_at_ts;
    return Math.max(0, Math.ceil((cdMins * 60 - elapsedSecs) / 60));
  }, [data?.watchdog, data?.active_config?.watchdog_consec_cooldown_mins, lastUpdatedTs]);

  const handleResetWatchdog = async () => {
    const cleaned = apiBase.trim().replace(/\/+$/, '');
    if (!cleaned || !isAllowedBackendUrl(cleaned)) {
      setWdResetMsg('後端網址無效或非 HTTPS');
      return;
    }
    if (wdResetTimerRef.current != null) {
      window.clearTimeout(wdResetTimerRef.current);
    }
    wdResetAbortRef.current?.abort();
    const ctrl = new AbortController();
    let timedOut = false;
    wdResetAbortRef.current = ctrl;
    wdResetTimerRef.current = window.setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, 10000);
    setWdResetting(true);
    setWdResetMsg(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const tok = getSavedAdminTokenForBase(cleaned);
      if (tok) headers['X-Admin-Token'] = tok;
      const res = await fetch(`${cleaned}/api/watchdog/reset`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ reset_drawdown_baseline: false }),
        signal: ctrl.signal,
      });
      if (res.status === 404) {
        setWdResetMsg('後端尚未部署 v10.6+ 重置 API');
        return;
      }
      if (res.status === 401) {
        setWdResetMsg('需要管理密碼驗證（HTTP 401），請先喺設定頁填寫 X-Admin-Token');
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok !== true) {
        setWdResetMsg(json?.error || `重置失敗（HTTP ${res.status}）`);
        return;
      }
      setWdResetMsg('已手動解鎖（保留當日回撤基線）');
      onRefresh();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (timedOut) {
          setWdResetMsg('重置請求逾時（10s），請確認後端狀態後重試');
        }
        return;
      }
      setWdResetMsg(err instanceof Error ? err.message : '網路錯誤');
    } finally {
      if (wdResetAbortRef.current === ctrl) {
        if (wdResetTimerRef.current != null) {
          window.clearTimeout(wdResetTimerRef.current);
          wdResetTimerRef.current = null;
        }
        setWdResetting(false);
      }
    }
  };

  const tradeGroups = useMemo(
    () => groupTradesBySignal(data?.recent_trades ?? []),
    [data?.recent_trades]
  );

  const filteredTradeGroups = useMemo(() => {
    if (tradeFilter === 'all') return tradeGroups;
    if (tradeFilter === 'filled') {
      return tradeGroups.filter((g) => g.rows.some((r) => r.fill_status === 'FILLED'));
    }
    if (tradeFilter === 'blocked') {
      return tradeGroups.filter((g) =>
        g.rows.some(
          (r) =>
            r.fill_status === 'BLOCKED_SOFT_BAN' ||
            r.fill_status === 'BLOCKED_WATCHDOG' ||
            r.fill_status === 'MISSED_SLIPPAGE'
        )
      );
    }
    return tradeGroups.filter((g) => g.hasPlanC);
  }, [tradeGroups, tradeFilter]);

  const filteredExportRows = useMemo(() => {
    if (tradeFilter === 'all') {
      return filteredTradeGroups.flatMap((g) => g.rows);
    }
    if (tradeFilter === 'filled') {
      return filteredTradeGroups.flatMap((g) =>
        g.rows.filter((r) => r.fill_status === 'FILLED')
      );
    }
    if (tradeFilter === 'blocked') {
      return filteredTradeGroups.flatMap((g) =>
        g.rows.filter(
          (r) =>
            r.fill_status === 'BLOCKED_SOFT_BAN' ||
            r.fill_status === 'BLOCKED_WATCHDOG' ||
            r.fill_status === 'MISSED_SLIPPAGE'
        )
      );
    }
    return filteredTradeGroups.flatMap((g) =>
      g.rows.filter((r) => r.ledger_type === 'plan_c')
    );
  }, [filteredTradeGroups, tradeFilter]);

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftUrl.trim().replace(/\/+$/, '');
    if (cleaned && !isAllowedBackendUrl(cleaned)) {
      setUrlError('後端網址必須使用 https://（本機測試可允許 http://localhost 或 http://127.0.0.1）');
      return;
    }
    setUrlError(null);
    onSaveApiBase(cleaned);
  };

  const activeMode = data?.mode || 'SHADOW_READ_ONLY';
  const backendMajor = parseBackendMajorVersion(data?.strategy_version);
  const extraAssetsList = data?.active_config?.extra_market_assets ?? [];
  const assetBadgeSummary = [
    (data?.active_config?.market_asset ?? 'eth').toUpperCase(),
    ...extraAssetsList.map((a) => a.toUpperCase()),
  ].join('/');

  return (
    <div className="flex flex-col gap-4">
      {/* Connection Bar */}
      <div className="bento-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#3B82F6]/[0.14] text-[#3B82F6]">
            <Link2 className="h-[18px] w-[18px]" strokeWidth={2} />
          </span>
          <div>
            <div className="text-[14px] font-semibold text-slate-900 dark:text-white">
              影子引擎後端連線
            </div>
            <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
              運行模式（{activeMode}），僅讀取 /paper.json
              {lastUpdatedTs
                ? ` · 上次同步 ${new Date(lastUpdatedTs).toLocaleTimeString('zh-Hant', { hour12: false })}`
                : ''}
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveUrl} className="flex w-full flex-col gap-1 sm:w-auto sm:items-end">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="url"
              value={draftUrl}
              onChange={(e) => {
                setDraftUrl(e.target.value);
                if (urlError) setUrlError(null);
              }}
              placeholder="https://your-shadow-backend.example"
              className="h-9 min-w-0 flex-1 rounded-xl border border-slate-900/[0.1] bg-slate-50 px-3 text-[12.5px] text-slate-900 placeholder:text-slate-400 focus:border-[#3B82F6] focus:outline-none dark:border-white/[0.1] dark:bg-[#0B0D13] dark:text-white sm:w-[270px]"
            />
            <button
              type="submit"
              className="h-9 shrink-0 cursor-pointer rounded-xl bg-[#3B82F6] px-3.5 text-[12.5px] font-medium text-white shadow-[0_2px_10px_rgba(59,130,246,0.35)] transition-all hover:bg-[#4F90F8] active:scale-[0.96]"
            >
              連線
            </button>
            {apiBase && (
              <button
                type="button"
                onClick={onRefresh}
                aria-label="重新整理"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-900/[0.08] text-slate-500 transition-colors hover:bg-slate-900/[0.05] dark:border-white/[0.08] dark:text-[#8B92A5] dark:hover:bg-white/[0.06]"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? 'animate-spin text-[#3B82F6]' : ''}`}
                />
              </button>
            )}
          </div>
          {urlError && (
            <span className="text-[11px] text-rose-500 dark:text-rose-400">{urlError}</span>
          )}
        </form>
      </div>

      {/* Engine Architecture Notice + Backend Version Indicator */}
      <div className="bento-card flex flex-wrap items-center justify-between gap-2.5 border-[#3B82F6]/20 px-4 py-3 text-[12.5px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#3B82F6] px-2.5 py-0.5 text-[11.5px] font-semibold text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            目前運行：方案 C（主帳本）
          </span>
          <span className="rounded-full border border-slate-900/[0.08] bg-slate-900/[0.04] px-2.5 py-0.5 text-[11.5px] text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#CBD5E1]">
            方案 B：對照帳本
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium ${
              data?.active_config?.maker_enabled === false
                ? 'border-slate-900/[0.08] bg-slate-900/[0.04] text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#8B92A5]'
                : 'border-[#14B8A6]/25 bg-[#14B8A6]/[0.1] text-[#0D9488] dark:text-[#2DD4BF]'
            }`}
          >
            {data?.active_config?.maker_enabled === false
              ? 'Maker：已停用（保留歷史紀錄）'
              : `Maker：Post-Only 雙邊掛單（≥${Math.round((data?.active_config?.maker_min_spread ?? 0.04) * 100)}¢ 價差 · T≤${Math.round(data?.active_config?.maker_max_secs ?? 260)}s）`}
          </span>
          <span className="rounded-full border border-amber-500/20 bg-amber-500/[0.1] px-2.5 py-0.5 text-[11.5px] text-amber-700 dark:text-amber-300">
            純探針：僅訊號被攔截時記錄
          </span>
          {data?.strategy_version && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                backendMajor >= 10 || data.strategy_version.includes('v9') || data.strategy_version.includes('twap5') || data.strategy_version.includes('mhvol') || data.strategy_version.includes('v8')
                  ? 'bg-[#10B981]/[0.14] text-[#059669] ring-1 ring-[#10B981]/25 dark:text-[#34D399]'
                  : 'bg-amber-500/[0.15] text-amber-700 ring-1 ring-amber-500/25 dark:text-amber-300'
              }`}
            >
              {backendMajor >= 10
                ? `${data.strategy_version} (${assetBadgeSummary} 5m${typeof data.active_config?.max_trades_per_bucket === 'number' ? ` · 燭限${data.active_config.max_trades_per_bucket}` : ''}${data.active_config?.maker_enabled === false ? ' · 純 Taker' : ''})${data.ledger_epoch ? ` · ${data.ledger_epoch}` : ''}`
                : data.strategy_version.includes('v9')
                  ? `後端運行 v9-eth5m（可升 v12.5）${data.ledger_epoch ? ` · ${data.ledger_epoch}` : ''}`
                  : data.strategy_version.includes('twap5')
                    ? `後端運行 v8-twap5（可升 v12.5）${data.ledger_epoch ? ` · ${data.ledger_epoch}` : ''}`
                    : data.strategy_version.includes('mhvol')
                      ? `後端運行 v8-mhvol（可升 v12.5）${data.ledger_epoch ? ` · ${data.ledger_epoch}` : ''}`
                      : data.strategy_version.includes('v8')
                        ? `後端運行 v8${data.ledger_epoch ? ` · ${data.ledger_epoch}` : ''}`
                        : data.strategy_version.includes('v7')
                          ? '後端運行 v7（待升 v12.5）'
                          : data.strategy_version.includes('v6')
                            ? '後端運行 v6（待升 v12.5）'
                            : `後端舊版 (${data.strategy_version})`}
            </span>
          )}
        </div>
        <span className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
          全部屬於同一個影子引擎，唔係多套獨立策略。
        </span>
      </div>

      {/* Empty, Paused, or Error state */}
      {!apiBase && (
        <div className="bento-card flex flex-col items-center justify-center gap-2 p-10 text-center">
          <Activity className="h-8 w-8 text-[#3B82F6]" />
          <div className="text-[15px] font-semibold text-slate-900 dark:text-white">
            尚未設定影子後端網址
          </div>
          <p className="max-w-md text-[13px] text-slate-500 dark:text-[#8B92A5]">
            請於上方輸入影子後端網址（或設定環境變數
            <code className="mx-1 rounded bg-slate-900/[0.06] px-1.5 py-0.5 text-[12px] dark:bg-white/[0.08]">
              VITE_SHADOW_API_URL
            </code>
            ），即可讀取即時 <code className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 text-[12px] dark:bg-white/[0.08]">/paper.json</code> 數據。
          </p>
        </div>
      )}

      {apiBase && !liveSync && !data && (
        <div className="bento-card flex flex-wrap items-center justify-between gap-3 p-4 text-[13px] text-slate-600 dark:text-[#CBD5E1]">
          <span>自動同步 /paper.json 已暫停，因此暫無即時帳本數據。</span>
          <button
            type="button"
            onClick={() => onToggleLiveSync(true)}
            className="cursor-pointer rounded-lg bg-[#3B82F6] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#4F90F8]"
          >
            恢復即時同步
          </button>
        </div>
      )}

      {error && apiBase && (
        <div className="bento-card flex items-center gap-3 border-amber-500/30 p-4 text-[13px] text-amber-600 dark:text-amber-400">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>
            {data
              ? `連線暫時異常（${error}），目前顯示最後一次成功同步數據。`
              : `連線失敗（${error}），請確認影子後端服務已啟動且允許 CORS。`}
          </span>
        </div>
      )}

      {data && (
        <>
          {/* Live Status Strip */}
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <div className="bento-card p-4">
              <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                {(data.active_config?.market_asset ?? (data.active_window?.window_id?.startsWith('btc-') ? 'btc' : 'eth')).toUpperCase()}/USD 中價
              </div>
              <div className="tabular-nums mt-1 text-[22px] font-bold text-slate-900 dark:text-white">
                {typeof data.spot_mid === 'number' && Number.isFinite(data.spot_mid) && data.spot_mid > 0
                  ? `$${data.spot_mid.toFixed(2)}`
                  : '--'}
              </div>
              <div className="tabular-nums mt-0.5 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                價差 {typeof data.spot_spread === 'number' && Number.isFinite(data.spot_spread) ? `$${data.spot_spread.toFixed(2)}` : '--'}
                {typeof data.basis_bn_cb === 'number' && Number.isFinite(data.basis_bn_cb)
                  ? ` · BN-CB ${data.basis_bn_cb >= 0 ? '+' : ''}${data.basis_bn_cb.toFixed(2)}`
                  : ''}
              </div>
            </div>

            <div className="bento-card p-4">
              <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">行情保護狀態</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-[14px] font-semibold">
                {data.feed_health?.all_healthy ? (
                  <span className="inline-flex items-center gap-1.5 text-[#059669] dark:text-[#34D399]">
                    <ShieldCheck className="h-4 w-4" />
                    正常
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="h-4 w-4" />
                    {data.feed_health?.status || '--'}
                  </span>
                )}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                BN:{data.feed_health?.binance_ok ? 'OK' : '--'} / CB:
                {data.feed_health?.coinbase_ok ? 'OK' : '--'} / PM:
                {data.feed_health?.polymarket_ok ? 'OK' : '--'}
              </div>
            </div>

            <div className="bento-card p-4">
              {(() => {
                const wdEnabled = data.watchdog
                  ? Boolean(data.watchdog.enabled)
                  : Boolean(data.active_config?.watchdog_enabled);
                const wdLocked = wdEnabled && Boolean(data.watchdog?.kill_switch_active);
                return (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                        Hard Watchdog（峰值回撤）
                      </div>
                      <div className="flex items-center gap-2">
                        {wdLocked && (
                          <button
                            type="button"
                            disabled={wdResetting}
                            onClick={handleResetWatchdog}
                            className="rounded-lg bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-500/25 disabled:opacity-50 dark:text-rose-300"
                          >
                            {wdResetting ? '解鎖中...' : '手動重置'}
                          </button>
                        )}
                        {onToggleWatchdog && (
                          <ToggleSwitch
                            checked={wdEnabled}
                            disabled={!data.watchdog || wdToggling}
                            onChange={onToggleWatchdog}
                            ariaLabel={wdEnabled ? '停用 Hard Watchdog' : '啟用 Hard Watchdog'}
                            size="sm"
                          />
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 text-[14px] font-semibold">
                      {!wdEnabled ? (
                        <span className="text-slate-500 dark:text-[#9CA3AF]">已停用（不鎖倉）</span>
                      ) : wdLocked ? (
                        <span className="text-rose-500">已鎖定熔斷</span>
                      ) : (
                        <span className="text-[#059669] dark:text-[#34D399]">保護中</span>
                      )}
                    </div>
                    <div className="tabular-nums mt-1 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                      連虧 {data.watchdog?.consecutive_losses ?? 0}
                      {typeof data.watchdog?.max_consec_losses === 'number'
                        ? `/${data.watchdog.max_consec_losses}`
                        : ''}{' '}
                      | 回撤 {fmtFixed((data.watchdog?.daily_drawdown_pct ?? 0) * 100, 2)}%
                      {typeof data.watchdog?.daily_peak_bankroll === 'number' &&
                      Number.isFinite(data.watchdog.daily_peak_bankroll) &&
                      data.watchdog.daily_peak_bankroll > 0
                        ? ` · 峰值 $${data.watchdog.daily_peak_bankroll.toFixed(2)}`
                        : ''}
                    </div>
                    {wdLocked && data.watchdog?.trigger_reason && (
                      <div className="mt-1 truncate text-[10.5px] text-rose-500/90 dark:text-rose-300/90" title={data.watchdog.trigger_reason}>
                        {data.watchdog.trigger_reason}
                        {wdCooldownLeftMins != null ? ` · 約 ${wdCooldownLeftMins}m 後自動解鎖` : ''}
                      </div>
                    )}
                    {wdEnabled && !wdLocked && (data.watchdog?.auto_reset_count ?? 0) > 0 && (
                      <div className="mt-1 text-[10.5px] text-slate-400 dark:text-[#8B92A5]">
                        本日自動冷卻重置 {data.watchdog?.auto_reset_count} 次
                      </div>
                    )}
                    {wdToggleFeedback && (
                      <div
                        className={`mt-1 text-[10.5px] font-medium ${
                          wdToggleFeedback.kind === 'error'
                            ? 'text-rose-500 dark:text-rose-300'
                            : 'text-[#059669] dark:text-[#34D399]'
                        }`}
                      >
                        {wdToggleFeedback.text}
                      </div>
                    )}
                    {wdResetMsg && (
                      <div className="mt-1 text-[10.5px] text-slate-600 dark:text-[#CBD5E1]">
                        {wdResetMsg}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="bento-card p-4">
              <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                校準模型（{data.strategy_version || '方案 C'}）
              </div>
              <div className="mt-1 truncate text-[15px] font-bold text-slate-900 dark:text-white">
                {data.calibration_version === 'identity-v0'
                  ? '未校準（identity-v0）'
                  : data.calibration_version || '--'}
              </div>
              <div className="tabular-nums mt-1 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                {data.active_config?.vol_model === 'short_term'
                  ? 'σ-short'
                  : data.active_config?.har_rv_floor
                    ? 'HAR-σ'
                    : data.active_config?.vol_model || 'σ-15/60'}{' '}
                {fmtFixed((data.sigma_ewma ?? 0) * 100, 4)}% · 分位{' '}
                {fmtFixed((data.vol_quantile ?? 0) * 100, 0)}%
              </div>
            </div>
          </div>

          {/* Extra Assets Live Strip (4-asset multi-market support) */}
          {data.extra_assets && data.extra_assets.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {data.extra_assets.map((ea) => {
                const statusReason = ea.last_eval?.status_reason ?? null;
                return (
                  <div key={ea.asset} className="bento-card flex flex-col gap-1.5 p-3.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {ea.asset.toUpperCase()}-UpDown-5m
                      </span>
                      <span className="flex items-center gap-1 text-[10.5px] font-medium">
                        {ea.official_strike_locked && (
                          <span className="rounded bg-[#3B82F6]/12 px-1.5 py-0.5 text-[#2563EB] dark:text-[#60A5FA]">
                            官方 K
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            ea.healthy
                              ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]'
                              : ea.healthy === false
                                ? 'bg-rose-500/12 text-rose-500'
                                : 'bg-slate-900/[0.06] text-slate-500 dark:bg-white/[0.08] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {ea.healthy ? '正常' : ea.healthy === false ? '異常' : '--'}
                        </span>
                      </span>
                    </div>
                    <div className="tabular-nums flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-600 dark:text-[#CBD5E1]">
                      <span>
                        S_t{' '}
                        {typeof ea.spot_mid === 'number' && Number.isFinite(ea.spot_mid) && ea.spot_mid > 0
                          ? `$${ea.spot_mid.toFixed(ea.spot_mid < 10 ? 4 : 2)}`
                          : '--'}
                      </span>
                      <span>
                        K{' '}
                        {typeof ea.strike_k === 'number' && Number.isFinite(ea.strike_k) && ea.strike_k > 0
                          ? `$${ea.strike_k.toFixed(ea.strike_k < 10 ? 4 : 2)}`
                          : '--'}
                      </span>
                    </div>
                    <div className="tabular-nums flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                      <span>
                        UP {ea.up_best_ask != null ? `$${fmtFixed(ea.up_best_ask, 2)}` : '--'} / DN{' '}
                        {ea.down_best_ask != null ? `$${fmtFixed(ea.down_best_ask, 2)}` : '--'}
                      </span>
                      {statusReason && (
                        <span className="max-w-[140px] truncate" title={statusReason}>
                          {statusReason}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live TWAP60 Evaluation Telemetry */}
          {data.last_eval && (() => {
            const evMeta = getEvalStatusMeta(
              data.last_eval.status_reason,
              data.active_config?.high_price_max_secs ?? 60,
              data.active_config?.min_roi_pct ?? 0
            );
            const officialLocked = Boolean(
              data.last_eval.official_strike_locked ?? data.active_window?.official_strike_locked
            );
            const clOffset = data.last_eval.chainlink_basis_offset;
            return (
              <div className="bento-card flex flex-col gap-2.5 p-4 text-[12.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      即時評估診斷（方案 C）· {data.last_eval.window_id}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                        officialLocked
                          ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                          : 'bg-amber-500/[0.15] text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {officialLocked ? '✓ 官方 Chainlink K' : '待鎖定官方 K'}
                    </span>
                    {typeof data.eval_latency_us === 'number' && data.eval_latency_us > 0 && (
                      <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 tabular-nums text-[11px] font-medium text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                        評估{' '}
                        {data.eval_latency_us >= 1000
                          ? `${(data.eval_latency_us / 1000).toFixed(2)} ms`
                          : `${data.eval_latency_us} µs`}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {evMeta.hint && (
                      <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                        {evMeta.hint}
                      </span>
                    )}
                    <span
                      className={`tabular-nums rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${evMeta.className}`}
                    >
                      {data.last_eval.status_reason}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 tabular-nums text-slate-600 dark:text-[#CBD5E1] sm:grid-cols-4">
                  <div>
                    <span className="text-slate-400 dark:text-[#8B92A5]">剩餘 / T_eff：</span>
                    {data.last_eval.time_remaining_s.toFixed(0)}s / {data.last_eval.t_eff_s.toFixed(1)}s
                  </div>
                  <div>
                    <span className="text-slate-400 dark:text-[#8B92A5]">基準 K：</span>$
                    {data.last_eval.strike_k.toFixed(2)}
                    {typeof clOffset === 'number' && (
                      <span className="ml-1 text-[11px] text-[#059669] dark:text-[#34D399]">
                        (CL {clOffset >= 0 ? '+' : ''}${clOffset.toFixed(2)})
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-400 dark:text-[#8B92A5]">UP 模型/賣一/EV：</span>
                    {(data.last_eval.up_p_fair * 100).toFixed(1)}% /{' '}
                    {data.last_eval.up_best_ask != null
                      ? `$${data.last_eval.up_best_ask.toFixed(2)}`
                      : '--'}{' '}
                    /{' '}
                    {data.last_eval.up_ev != null
                      ? `${(data.last_eval.up_ev * 100).toFixed(2)}%`
                      : '--'}
                  </div>
                  <div>
                    <span className="text-slate-400 dark:text-[#8B92A5]">DN 模型/賣一/EV：</span>
                    {(data.last_eval.dn_p_fair * 100).toFixed(1)}% /{' '}
                    {data.last_eval.dn_best_ask != null
                      ? `$${data.last_eval.dn_best_ask.toFixed(2)}`
                      : '--'}{' '}
                    /{' '}
                    {data.last_eval.dn_ev != null
                      ? `${(data.last_eval.dn_ev * 100).toFixed(2)}%`
                      : '--'}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 4 Launch Gates (Plan C Main Ledger) */}
          {data.gates && data.gates.length > 0 && (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {data.gates.map((g) => (
                <div key={g.id} className="bento-card flex flex-col gap-2 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium text-slate-500 dark:text-[#8B92A5]">
                      {g.label}
                    </span>
                    {g.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-400" />
                    )}
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="tabular-nums text-[22px] font-bold text-slate-900 dark:text-white">
                      {g.current_display}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        g.passed
                          ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                          : 'bg-rose-500/[0.14] text-rose-500 dark:text-rose-400'
                      }`}
                    >
                      {g.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Plan C vs Plan B vs Post-Only Maker Reference Ledger Table */}
          {data.plan_c && data.plan_b && (() => {
            const c = data.plan_c;
            const b = data.plan_b;
            const m = data.maker ?? null;
            const fmtPnl = (v: number) => formatSignedUsd(v);
            const pnlCls = (v: number) =>
              v > 0
                ? 'text-[#059669] dark:text-[#34D399]'
                : v < 0
                  ? 'text-rose-500 dark:text-rose-400'
                  : 'text-slate-900 dark:text-white';
            const fmtSettledPair = (l: typeof c | null) =>
              !l ? '--' : l.settled_trades > 0 ? `${fmtFixed(l.actual_win_rate_pct, 1)}% / ${fmtFixed(l.avg_pred_prob_pct, 1)}%` : '-- / --';
            const fmtSettledPct = (l: typeof c | null, val: number | undefined, digits = 2) =>
              !l || l.settled_trades <= 0 || typeof val !== 'number' || !Number.isFinite(val)
                ? '--'
                : `${val.toFixed(digits)}%`;
            const rows: Array<{
              label: string;
              valC: string;
              valB: string;
              valM: string;
              clsC?: string;
              clsB?: string;
              clsM?: string;
            }> = [
              {
                label: '總成交筆數',
                valC: `${c.filled_trades}`,
                valB: `${b.filled_trades}`,
                valM: m ? `${m.filled_trades}` : '--',
              },
              {
                label: '跳過 / 未成交率',
                valC: `${fmtFixed(c.skip_rate_pct, 1)}%`,
                valB: `${fmtFixed(b.skip_rate_pct, 1)}%`,
                valM: m ? `${fmtFixed(m.skip_rate_pct, 1)}%` : '--',
              },
              {
                label: '實際 / 預測勝率',
                valC: fmtSettledPair(c),
                valB: fmtSettledPair(b),
                valM: fmtSettledPair(m),
              },
              {
                label: '平均校準偏差',
                valC: fmtSettledPct(c, c.calibration_error_pct, 2),
                valB: fmtSettledPct(b, b.calibration_error_pct, 2),
                valM: fmtSettledPct(m, m?.calibration_error_pct, 2),
              },
              ...(typeof c.binned_ece_pct === 'number'
                ? [
                    {
                      label: '分箱 ECE (10-bin)',
                      valC: fmtSettledPct(c, c.binned_ece_pct, 2),
                      valB: fmtSettledPct(b, b.binned_ece_pct, 2),
                      valM: fmtSettledPct(m, m?.binned_ece_pct, 2),
                    },
                  ]
                : []),
              ...(c.brier_model != null || b.brier_model != null || m?.brier_model != null
                ? [
                    {
                      label: 'Brier（模型 / 盤口 / 差）',
                      valC:
                        c.brier_model != null && Number.isFinite(c.brier_model)
                          ? `${c.brier_model.toFixed(4)} / ${c.brier_market != null && Number.isFinite(c.brier_market) ? c.brier_market.toFixed(4) : '--'}${c.brier_edge != null && Number.isFinite(c.brier_edge) ? ` (${c.brier_edge >= 0 ? '+' : ''}${c.brier_edge.toFixed(4)})` : ''}`
                          : '--',
                      valB:
                        b.brier_model != null && Number.isFinite(b.brier_model)
                          ? `${b.brier_model.toFixed(4)} / ${b.brier_market != null && Number.isFinite(b.brier_market) ? b.brier_market.toFixed(4) : '--'}${b.brier_edge != null && Number.isFinite(b.brier_edge) ? ` (${b.brier_edge >= 0 ? '+' : ''}${b.brier_edge.toFixed(4)})` : ''}`
                          : '--',
                      valM:
                        m?.brier_model != null && Number.isFinite(m.brier_model)
                          ? `${m.brier_model.toFixed(4)} / ${m.brier_market != null && Number.isFinite(m.brier_market) ? m.brier_market.toFixed(4) : '--'}${m.brier_edge != null && Number.isFinite(m.brier_edge) ? ` (${m.brier_edge >= 0 ? '+' : ''}${m.brier_edge.toFixed(4)})` : ''}`
                          : '--',
                    },
                  ]
                : []),
              ...(c.t_stat != null || b.t_stat != null || m?.t_stat != null
                ? [
                    {
                      label: '統計顯著性 (t-stat)',
                      valC: c.t_stat != null && Number.isFinite(c.t_stat) ? `${c.t_stat >= 0 ? '+' : ''}${c.t_stat.toFixed(2)}` : '--',
                      valB: b.t_stat != null && Number.isFinite(b.t_stat) ? `${b.t_stat >= 0 ? '+' : ''}${b.t_stat.toFixed(2)}` : '--',
                      valM: m?.t_stat != null && Number.isFinite(m.t_stat) ? `${m.t_stat >= 0 ? '+' : ''}${m.t_stat.toFixed(2)}` : '--',
                    },
                  ]
                : []),
              {
                label: '逆向選擇中招率',
                valC: fmtSettledPct(c, c.adverse_selection_rate_pct, 1),
                valB: fmtSettledPct(b, b.adverse_selection_rate_pct, 1),
                valM: fmtSettledPct(m, m?.adverse_selection_rate_pct, 1),
              },
              {
                label: '軟封禁 / 熔斷攔截',
                valC: `${c.blocked_by_bandit}`,
                valB: `${b.blocked_by_bandit}`,
                valM: m ? `${m.blocked_by_bandit}` : '--',
              },
              {
                label: '累計淨利 (USD)',
                valC: fmtPnl(c.net_pnl),
                valB: fmtPnl(b.net_pnl),
                valM: m ? fmtPnl(m.net_pnl) : '--',
                clsC: `font-semibold ${pnlCls(c.net_pnl)}`,
                clsB: `font-medium ${pnlCls(b.net_pnl)}`,
                clsM: m ? `font-semibold ${pnlCls(m.net_pnl)}` : undefined,
              },
              {
                label: '最大回撤 (USD)',
                valC: `$${fmtFixed(c.max_drawdown_usd, 2)}`,
                valB: `$${fmtFixed(b.max_drawdown_usd, 2)}`,
                valM: m ? `$${fmtFixed(m.max_drawdown_usd, 2)}` : '--',
              },
            ];
            return (
              <div className="bento-card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                      方案 C（主帳本）vs 方案 B（Taker 對照）vs Maker（{data.active_config?.maker_enabled === false ? '已停用 · 歷史紀錄' : 'Post-Only 掛單對照'}）
                    </h2>
                    <p className="mt-0.5 text-[12px] text-slate-500 dark:text-[#8B92A5]">
                      三個帳本共用同一套唯讀影子引擎（{data.strategy_version ?? 'plan-c-v12.5-twap-lock-4asset'}）：方案 B 作無軟封禁／熔斷對照；
                      {data.active_config?.maker_enabled === false
                        ? ' Maker 被動報價目前已停用，只保留 SQLite 歷史紀錄供回顧（唔再產生報價或混入延遲統計）。'
                        : ` Maker 模擬 0% 費＋${Math.round((data.active_config?.maker_rebate_rate ?? 0.2) * 100)}% 返佣、雙邊價差≥${Math.round((data.active_config?.maker_min_spread ?? 0.04) * 100)}¢ 並嚴格跌穿先成交（含 Perp 撤單與三段式延遲）。`}
                      {data.probe
                        ? ` 純探針目前紀錄 ${data.probe.total_signals} 筆（成交 ${data.probe.filled_trades}）。`
                        : ''}
                    </p>
                  </div>
                </div>

                {/* Mobile Compact Rows */}
                <div className="flex flex-col gap-2 md:hidden">
                  {rows.map((r) => (
                    <div key={r.label} className="bento-subcard flex flex-col gap-1 px-3.5 py-2.5 text-[12px]">
                      <span className="text-slate-500 dark:text-[#8B92A5]">{r.label}</span>
                      <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                        <span className={r.clsC || 'font-semibold text-[#2563EB] dark:text-[#60A5FA]'}>
                          C: {r.valC}
                        </span>
                        <span className={r.clsB || 'text-slate-600 dark:text-[#CBD5E1]'}>
                          B: {r.valB}
                        </span>
                        <span className={r.clsM || 'font-medium text-[#0D9488] dark:text-[#2DD4BF]'}>
                          M: {r.valM}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[580px] text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-slate-900/[0.08] text-slate-500 dark:border-white/[0.06] dark:text-[#8B92A5]">
                        <th className="py-2.5 font-medium">指標</th>
                        <th className="py-2.5 font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                          方案 C（主帳本 · Taker）
                        </th>
                        <th className="py-2.5 font-medium">方案 B（對照 · Taker）</th>
                        <th className="py-2.5 font-semibold text-[#0D9488] dark:text-[#2DD4BF]">
                          Maker（Post-Only 掛單）
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/[0.05] tabular-nums dark:divide-white/[0.05]">
                      {rows.map((r) => (
                        <tr key={r.label}>
                          <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">{r.label}</td>
                          <td className={`py-2.5 ${r.clsC || 'font-medium text-slate-900 dark:text-white'}`}>
                            {r.valC}
                          </td>
                          <td className={`py-2.5 ${r.clsB || 'text-slate-600 dark:text-[#CBD5E1]'}`}>
                            {r.valB}
                          </td>
                          <td className={`py-2.5 ${r.clsM || 'font-medium text-slate-900 dark:text-white'}`}>
                            {r.valM}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* Paired Recent Trades by Signal with Filter Pills */}
          <div className="bento-card p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
              <div>
                <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                  近期模擬紀錄（按同一筆訊號分組）
                </h2>
                <p className="mt-0.5 text-[12px] text-slate-500 dark:text-[#8B92A5]">
                  同一窗口、方向同時間觸發嘅訊號會合併標示，避免誤以為係獨立兩筆交易。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums rounded-full bg-slate-900/[0.05] px-2.5 py-0.5 text-[11.5px] font-medium text-slate-600 dark:bg-white/[0.07] dark:text-[#CBD5E1]">
                  顯示 {filteredTradeGroups.length} / {tradeGroups.length} 組訊號
                </span>
                <button
                  type="button"
                  disabled={filteredExportRows.length === 0}
                  onClick={() => {
                    downloadTradesCsv(
                      filteredExportRows,
                      buildCsvFilename(data.ledger_epoch, tradeFilter, data.active_config?.market_asset)
                    );
                  }}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-900/[0.09] bg-slate-900/[0.03] px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.07] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#E5E7EB] dark:hover:bg-white/[0.09]"
                  title="將目前篩選結果匯出為 Excel 相容 UTF-8 CSV（含 HKT 時間與延遲）"
                >
                  <Download className="h-3.5 w-3.5 text-[#3B82F6]" />
                  匯出 CSV
                </button>
              </div>
            </div>

            {tradeGroups.length > 0 && (
              <div className="mb-3.5 flex flex-wrap items-center gap-1.5">
                {([
                  ['all', '全部'],
                  ['filled', '僅成交'],
                  ['blocked', '僅攔截 / 滑點'],
                  ['plan_c', '方案 C'],
                ] as const).map(([key, label]) => {
                  const active = tradeFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTradeFilter(key)}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
                        active
                          ? 'bg-[#3B82F6] text-white shadow-[0_2px_8px_rgba(59,130,246,0.3)]'
                          : 'border border-slate-900/[0.08] bg-slate-900/[0.03] text-slate-600 hover:bg-slate-900/[0.06] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#CBD5E1] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredTradeGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-900/[0.1] px-4 py-6 text-center text-[13px] text-slate-500 dark:border-white/[0.1] dark:text-[#8B92A5]">
                {tradeGroups.length === 0
                  ? '暫無近期模擬紀錄（/paper.json 嘅 recent_trades 目前為空）。'
                  : '目前篩選條件下無對應紀錄，請切換上方篩選標籤。'}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {filteredTradeGroups.map((group) => {
                  const isMultiLedger = group.rows.length > 1;
                  const distinctCount = new Set(group.rows.map((r) => r.ledger_type)).size;
                  return (
                    <div
                      key={group.key}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isMultiLedger
                          ? 'border-[#3B82F6]/25 bg-[#3B82F6]/[0.04] dark:border-[#3B82F6]/30 dark:bg-[#3B82F6]/[0.06]'
                          : 'border-slate-900/[0.07] bg-slate-900/[0.015] dark:border-white/[0.07] dark:bg-white/[0.02]'
                      }`}
                    >
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular-nums text-[12.5px] font-semibold text-slate-900 dark:text-white">
                            {group.window_id}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              group.direction === 'UP'
                                ? 'bg-[#14B8A6]/[0.15] text-[#0D9488] dark:text-[#2DD4BF]'
                                : 'bg-[#3B82F6]/[0.14] text-[#2563EB] dark:text-[#60A5FA]'
                            }`}
                          >
                            {group.direction}
                          </span>
                          <span className="rounded-md bg-slate-900/[0.05] px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-white/[0.07] dark:text-[#CBD5E1]">
                            {group.bucket_id}
                          </span>
                          <span className="tabular-nums text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                            {formatSignalTime(group.signal_ts)}
                          </span>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isMultiLedger
                              ? 'bg-[#3B82F6] text-white shadow-[0_2px_8px_rgba(59,130,246,0.3)]'
                              : 'bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.08] dark:text-[#CBD5E1]'
                          }`}
                        >
                          {isMultiLedger && <GitCompareArrows className="h-3.5 w-3.5" />}
                          {getGroupRelationLabel(group)}
                        </span>
                      </div>

                      {isMultiLedger && (
                        <div className="mb-2 text-[11.5px] text-[#2563EB] dark:text-[#93C5FD]">
                          同一次訊號同時寫入呢 {distinctCount} 個帳本，並非獨立 {group.rows.length} 筆交易。
                        </div>
                      )}

                      {/* Mobile Stacked Trade Cards */}
                      <div className="flex flex-col gap-2 md:hidden">
                        {group.rows.map((row) => {
                          const meta = LEDGER_META[row.ledger_type] ?? {
                            label: row.ledger_type,
                            className:
                              'bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.08] dark:text-[#CBD5E1]',
                          };
                          const fillMeta = getFillBadgeMeta(row.fill_status);
                          const attrMeta = getAttributionMeta(row.attribution, row.fill_status);
                          return (
                            <div
                              key={row.trade_uid}
                              className="bento-subcard flex flex-col gap-1.5 p-2.5 text-[12px]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span
                                  className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${meta.className}`}
                                >
                                  {meta.label}
                                </span>
                                <span
                                  className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${fillMeta.className}`}
                                >
                                  {fillMeta.label}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                                <span className="text-slate-600 dark:text-[#CBD5E1]">
                                  均價{' '}
                                  <strong className="text-slate-900 dark:text-white">
                                    {row.fill_price_vwap != null && Number.isFinite(row.fill_price_vwap)
                                      ? `$${row.fill_price_vwap.toFixed(3)}`
                                      : '--'}
                                  </strong>{' '}
                                  · 勝率 {fmtFixed(row.p_true * 100, 1)}% · EV{' '}
                                  {formatSignedPct(row.ev_at_sig * 100, 2)}
                                </span>
                                <span
                                  className={`font-semibold ${
                                    row.net_pnl == null
                                      ? 'text-slate-400 dark:text-[#8B92A5]'
                                      : row.net_pnl > 0
                                        ? 'text-[#059669] dark:text-[#34D399]'
                                        : row.net_pnl < 0
                                          ? 'text-rose-500 dark:text-rose-400'
                                          : 'text-slate-600 dark:text-[#CBD5E1]'
                                  }`}
                                >
                                  {row.net_pnl != null
                                    ? formatSignedUsd(row.net_pnl)
                                    : row.fill_status === 'FILLED'
                                      ? '待結算'
                                      : '未成交'}
                                </span>
                              </div>
                              <div className={`truncate text-[11px] ${attrMeta.className}`} title={row.skip_reason ?? undefined}>
                                {row.skip_reason && row.fill_status !== 'FILLED'
                                  ? row.skip_reason
                                  : attrMeta.label}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table */}
                      <div className="hidden overflow-x-auto md:block">
                        <table className="w-full min-w-[540px] text-left text-[12.5px]">
                          <thead>
                            <tr className="border-b border-slate-900/[0.07] text-[11.5px] text-slate-500 dark:border-white/[0.06] dark:text-[#8B92A5]">
                              <th className="py-1.5 pr-3 font-medium">帳本</th>
                              <th className="py-1.5 pr-3 font-medium">狀態</th>
                              <th className="py-1.5 pr-3 font-medium">成交均價</th>
                              <th className="py-1.5 pr-3 font-medium">模型勝率 / EV</th>
                              <th className="py-1.5 pr-3 font-medium">淨損益</th>
                              <th className="py-1.5 pr-3 font-medium">歸因</th>
                              <th className="py-1.5 font-medium">紀錄 ID</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-900/[0.05] tabular-nums dark:divide-white/[0.05]">
                            {group.rows.map((row) => {
                              const meta = LEDGER_META[row.ledger_type] ?? {
                                label: row.ledger_type,
                                className:
                                  'bg-slate-900/[0.06] text-slate-600 dark:bg-white/[0.08] dark:text-[#CBD5E1]',
                              };
                              const fillMeta = getFillBadgeMeta(row.fill_status);
                              const attrMeta = getAttributionMeta(row.attribution, row.fill_status);
                              return (
                                <tr key={row.trade_uid}>
                                  <td className="py-2 pr-3">
                                    <span
                                      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
                                    >
                                      {meta.label}
                                    </span>
                                  </td>
                                  <td className="py-2 pr-3">
                                    <span
                                      className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${fillMeta.className}`}
                                    >
                                      {fillMeta.label}
                                    </span>
                                  </td>
                                  <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">
                                    {row.fill_price_vwap != null && Number.isFinite(row.fill_price_vwap)
                                      ? `$${row.fill_price_vwap.toFixed(3)}`
                                      : '--'}
                                  </td>
                                  <td className="py-2 pr-3 text-slate-600 dark:text-[#CBD5E1]">
                                    {fmtFixed(row.p_true * 100, 1)}% /{' '}
                                    {formatSignedPct(row.ev_at_sig * 100, 2)}
                                  </td>
                                  <td
                                    className={`py-2 pr-3 font-semibold ${
                                      row.net_pnl == null
                                        ? 'text-slate-400 dark:text-[#8B92A5]'
                                        : row.net_pnl > 0
                                          ? 'text-[#059669] dark:text-[#34D399]'
                                          : row.net_pnl < 0
                                            ? 'text-rose-500 dark:text-rose-400'
                                            : 'text-slate-600 dark:text-[#CBD5E1]'
                                    }`}
                                  >
                                    {row.net_pnl != null
                                      ? formatSignedUsd(row.net_pnl)
                                      : row.fill_status === 'FILLED'
                                        ? '待結算'
                                        : '未成交'}
                                  </td>
                                  <td className={`whitespace-nowrap py-2 pr-3 text-[11.5px] ${attrMeta.className}`} title={row.skip_reason ?? undefined}>
                                    {row.skip_reason && row.fill_status !== 'FILLED'
                                      ? row.skip_reason
                                      : attrMeta.label}
                                  </td>
                                  <td className="max-w-[140px] truncate py-2 text-[11px] text-slate-400 dark:text-[#8B92A5]" title={row.trade_uid}>
                                    {row.trade_uid}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Post-Only Maker Shadow Ledger Recent Trades */}
          {(() => {
            const makerMaxSecs = Math.round(data.active_config?.maker_max_secs ?? 260);
            const makerPriceMin = (data.active_config?.maker_price_min ?? 0.15).toFixed(2);
            const makerPriceMax = (data.active_config?.maker_price_max ?? 0.85).toFixed(2);
            const makerRebatePct = Math.round((data.active_config?.maker_rebate_rate ?? 0.2) * 100);
            const makerEnabled = Boolean(data.active_config?.maker_enabled);
            const makerMinSpreadCents = Math.round((data.active_config?.maker_min_spread ?? 0.04) * 100);
            const makerRows = data.recent_maker_trades ?? [];
            return (
          <div className="bento-card p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
              <div>
                <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                  Maker（Post-Only 掛單{makerEnabled ? '對照' : ' · 已停用'}）近期{makerEnabled ? '模擬' : '歷史'}紀錄
                </h2>
                <p className="mt-0.5 text-[12px] text-slate-500 dark:text-[#8B92A5]">
                  {makerEnabled
                    ? `獨立讀取 /paper.json 嘅 recent_maker_trades（0% 費＋${makerRebatePct}% 返佣，雙邊價差≥${makerMinSpreadCents}¢、區間 $${makerPriceMin}–$${makerPriceMax}、T≤${makerMaxSecs}s 並嚴格跌穿先成交）。`
                    : `Maker 被動報價已停用，以下為保留於 SQLite 嘅歷史模擬紀錄（0% 費＋${makerRebatePct}% 返佣；可透過 ?maker_limit= 查詢最多 2000 筆）。`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums rounded-full bg-[#14B8A6]/[0.12] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#0D9488] dark:text-[#2DD4BF]">
                  {makerRows.length} 筆掛單紀錄
                </span>
                <button
                  type="button"
                  disabled={makerRows.length === 0}
                  onClick={() =>
                    downloadTradesCsv(
                      makerRows,
                      buildCsvFilename(data.ledger_epoch, 'maker', data.active_config?.market_asset)
                    )
                  }
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-900/[0.09] bg-slate-900/[0.03] px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.07] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#E5E7EB] dark:hover:bg-white/[0.09]"
                  title="匯出 Maker Post-Only 模擬紀錄為 Excel 相容 UTF-8 CSV"
                >
                  <Download className="h-3.5 w-3.5 text-[#14B8A6]" />
                  匯出 CSV
                </button>
              </div>
            </div>

            {makerRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-900/[0.1] px-4 py-5 text-center text-[13px] text-slate-500 dark:border-white/[0.1] dark:text-[#8B92A5]">
                {makerEnabled
                  ? `暫無 Maker Post-Only 模擬紀錄（雙邊價差≥${makerMinSpreadCents}¢、區間 $${makerPriceMin}–$${makerPriceMax}、T≤${makerMaxSecs}s 並嚴格跌穿限價先成交）。`
                  : 'Maker 被動報價目前已停用，且未有歷史紀錄。'}
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-2 md:hidden">
                  {(data.recent_maker_trades ?? []).map((row) => {
                    const fillMeta = getFillBadgeMeta(row.fill_status);
                    const attrMeta = getAttributionMeta(row.attribution, row.fill_status);
                    return (
                      <div key={row.trade_uid} className="bento-subcard flex flex-col gap-1.5 p-3 text-[12px]">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
                              {row.window_id}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${
                                row.direction === 'UP'
                                  ? 'bg-[#14B8A6]/[0.15] text-[#0D9488] dark:text-[#2DD4BF]'
                                  : 'bg-[#3B82F6]/[0.14] text-[#2563EB] dark:text-[#60A5FA]'
                              }`}
                            >
                              {row.direction}
                            </span>
                          </div>
                          <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${fillMeta.className}`}>
                            {fillMeta.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                          <span className="text-slate-600 dark:text-[#CBD5E1]">
                            限價{' '}
                            <strong className="text-slate-900 dark:text-white">
                              {row.fill_price_vwap != null && Number.isFinite(row.fill_price_vwap)
                                ? `$${row.fill_price_vwap.toFixed(2)}`
                                : row.best_ask_at_sig != null && Number.isFinite(row.best_ask_at_sig)
                                  ? `$${row.best_ask_at_sig.toFixed(2)} (限價)`
                                  : '--'}
                            </strong>{' '}
                            · 勝率 {fmtFixed(row.p_true * 100, 1)}% · EV{' '}
                            {formatSignedPct(row.ev_at_sig * 100, 2)}
                          </span>
                          <span
                            className={`font-semibold ${
                              row.net_pnl == null
                                ? 'text-slate-400 dark:text-[#8B92A5]'
                                : row.net_pnl > 0
                                  ? 'text-[#059669] dark:text-[#34D399]'
                                  : row.net_pnl < 0
                                    ? 'text-rose-500 dark:text-rose-400'
                                    : 'text-slate-600 dark:text-[#CBD5E1]'
                            }`}
                          >
                            {row.net_pnl != null
                              ? formatSignedUsd(row.net_pnl)
                              : row.fill_status === 'FILLED'
                                ? '待結算'
                                : '未成交'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={`truncate ${attrMeta.className}`} title={row.skip_reason ?? undefined}>
                            {row.skip_reason && row.fill_status !== 'FILLED'
                              ? row.skip_reason
                              : attrMeta.label}
                          </span>
                          <span className="tabular-nums text-slate-400 dark:text-[#8B92A5]">
                            {formatSignalTime(row.signal_ts)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[600px] text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-slate-900/[0.08] text-[11.5px] text-slate-500 dark:border-white/[0.06] dark:text-[#8B92A5]">
                        <th className="py-2 pr-3 font-medium">窗口 / 時間</th>
                        <th className="py-2 pr-3 font-medium">方向 / 桶</th>
                        <th className="py-2 pr-3 font-medium">狀態</th>
                        <th className="py-2 pr-3 font-medium">限價成交</th>
                        <th className="py-2 pr-3 font-medium">模型勝率 / EV</th>
                        <th className="py-2 pr-3 font-medium">淨損益（含返佣）</th>
                        <th className="py-2 font-medium">歸因</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/[0.05] tabular-nums dark:divide-white/[0.05]">
                      {(data.recent_maker_trades ?? []).map((row) => {
                        const fillMeta = getFillBadgeMeta(row.fill_status);
                        const attrMeta = getAttributionMeta(row.attribution, row.fill_status);
                        return (
                          <tr key={row.trade_uid}>
                            <td className="py-2 pr-3">
                              <div className="font-medium text-slate-900 dark:text-white">{row.window_id}</div>
                              <div className="text-[11px] text-slate-400 dark:text-[#8B92A5]">
                                {formatSignalTime(row.signal_ts)}
                              </div>
                            </td>
                            <td className="py-2 pr-3">
                              <span
                                className={`mr-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                                  row.direction === 'UP'
                                    ? 'bg-[#14B8A6]/[0.15] text-[#0D9488] dark:text-[#2DD4BF]'
                                    : 'bg-[#3B82F6]/[0.14] text-[#2563EB] dark:text-[#60A5FA]'
                                }`}
                              >
                                {row.direction}
                              </span>
                              <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
                                {row.bucket_id}
                              </span>
                            </td>
                            <td className="py-2 pr-3">
                              <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${fillMeta.className}`}>
                                {fillMeta.label}
                              </span>
                            </td>
                            <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">
                              {row.fill_price_vwap != null && Number.isFinite(row.fill_price_vwap)
                                ? `$${row.fill_price_vwap.toFixed(2)}`
                                : row.best_ask_at_sig != null && Number.isFinite(row.best_ask_at_sig)
                                  ? `$${row.best_ask_at_sig.toFixed(2)} (限價)`
                                  : '--'}
                            </td>
                            <td className="py-2 pr-3 text-slate-600 dark:text-[#CBD5E1]">
                              {fmtFixed(row.p_true * 100, 1)}% / {formatSignedPct(row.ev_at_sig * 100, 2)}
                            </td>
                            <td
                              className={`py-2 pr-3 font-semibold ${
                                row.net_pnl == null
                                  ? 'text-slate-400 dark:text-[#8B92A5]'
                                  : row.net_pnl > 0
                                    ? 'text-[#059669] dark:text-[#34D399]'
                                    : row.net_pnl < 0
                                      ? 'text-rose-500 dark:text-rose-400'
                                      : 'text-slate-600 dark:text-[#CBD5E1]'
                              }`}
                            >
                              {row.net_pnl != null
                                ? formatSignedUsd(row.net_pnl)
                                : row.fill_status === 'FILLED'
                                  ? '待結算'
                                  : '未成交'}
                            </td>
                            <td className={`whitespace-nowrap py-2 text-[11.5px] ${attrMeta.className}`} title={row.skip_reason ?? undefined}>
                              {row.skip_reason && row.fill_status !== 'FILLED'
                                ? row.skip_reason
                                : attrMeta.label}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
            );
          })()}

          {/* 6-Bucket Bandit Snapshot (Plan C classification with W_k bar & mobile cards) */}
          <div className="bento-card p-5">
            <h2 className="mb-1 text-[15px] font-semibold text-slate-900 dark:text-white">
              方案 C 狀態桶即時信任度（6 個分類）
            </h2>
            <p className="mb-3 text-[12px] text-slate-500 dark:text-[#8B92A5]">
              直接讀取 /paper.json 嘅 buckets；屬於方案 C 入面嘅波動率 × 剩餘時間分類，唔係 6 套策略。
            </p>
            {(data.buckets ?? []).length === 0 ? (
              <div className="py-5 text-center text-[13px] text-slate-500 dark:text-[#8B92A5]">
                /paper.json 暫無 buckets 數據。
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-2.5 md:hidden">
                  {(data.buckets ?? []).map((b) => {
                    const pct = Number.isFinite(b.w_k) ? Math.max(0, Math.min(100, Math.round(b.w_k * 100))) : 0;
                    const barCls =
                      b.state === 'ALLOW'
                        ? 'bg-[#10B981]'
                        : b.state === 'THROTTLE'
                          ? 'bg-amber-500'
                          : 'bg-rose-500';
                    return (
                      <div key={b.bucket_id} className="bento-subcard flex flex-col gap-2 p-3 text-[12px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {b.bucket_id}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                              b.state === 'ALLOW'
                                ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                                : b.state === 'THROTTLE'
                                  ? 'bg-amber-500/[0.15] text-amber-600 dark:text-amber-400'
                                  : 'bg-rose-500/[0.14] text-rose-500 dark:text-rose-400'
                            }`}
                          >
                            {b.state}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 tabular-nums">
                          <span className="w-14 font-semibold">W_k {fmtFixed(b.w_k, 2)}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.1]">
                            <div
                              className={`h-full rounded-full ${barCls}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-slate-500 dark:text-[#8B92A5]">
                            {fmtFixed(b.min_edge_k * 100, 2)}%
                          </span>
                        </div>
                        <div className="flex justify-between tabular-nums text-[11px] text-slate-500 dark:text-[#8B92A5]">
                          <span>樣本 {b.sample_count} / 探針 {b.probe_count ?? 0}</span>
                          <span>逆向 {b.adverse_count ?? 0} · 連勝 {b.consecutive_pos_probes ?? 0}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[620px] text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-slate-900/[0.08] text-slate-500 dark:border-white/[0.06] dark:text-[#8B92A5]">
                        <th className="py-2.5 font-medium">桶 ID</th>
                        <th className="py-2.5 font-medium">波動 / 時間</th>
                        <th className="py-2.5 font-medium">W_k 信任進度</th>
                        <th className="py-2.5 font-medium">燈號</th>
                        <th className="py-2.5 font-medium">有效 Min_Edge</th>
                        <th className="py-2.5 font-medium">樣本 / 探針</th>
                        <th className="py-2.5 font-medium">逆向 / 連勝探針</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/[0.05] tabular-nums dark:divide-white/[0.05]">
                      {(data.buckets ?? []).map((b) => {
                        const pct = Number.isFinite(b.w_k) ? Math.max(0, Math.min(100, Math.round(b.w_k * 100))) : 0;
                        const barCls =
                          b.state === 'ALLOW'
                            ? 'bg-[#10B981]'
                            : b.state === 'THROTTLE'
                              ? 'bg-amber-500'
                              : 'bg-rose-500';
                        return (
                          <tr key={b.bucket_id}>
                            <td className="py-2.5 font-medium">{b.bucket_id}</td>
                            <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">
                              {b.vol_regime || '--'} / {b.time_regime || '--'}
                            </td>
                            <td className="py-2.5">
                              <div className="flex items-center gap-2">
                                <span className="w-9 font-semibold">{fmtFixed(b.w_k, 2)}</span>
                                <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.1]">
                                  <div
                                    className={`h-full rounded-full ${barCls}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  b.state === 'ALLOW'
                                    ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                                    : b.state === 'THROTTLE'
                                      ? 'bg-amber-500/[0.15] text-amber-600 dark:text-amber-400'
                                      : 'bg-rose-500/[0.14] text-rose-500 dark:text-rose-400'
                                }`}
                              >
                                {b.state}
                              </span>
                            </td>
                            <td className="py-2.5">{fmtFixed(b.min_edge_k * 100, 2)}%</td>
                            <td className="py-2.5">
                              {b.sample_count} / {b.probe_count ?? 0}
                            </td>
                            <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">
                              {b.adverse_count ?? 0} / {b.consecutive_pos_probes ?? 0}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

