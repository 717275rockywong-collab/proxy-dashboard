import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Link2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

interface GateStatus {
  id: string;
  label: string;
  current_display: string;
  target_display: string;
  passed: boolean;
}

interface LedgerMetrics {
  ledger_type: string;
  bankroll: number;
  net_pnl: number;
  max_drawdown_usd: number;
  total_signals: number;
  filled_trades: number;
  settled_trades: number;
  skipped_trades: number;
  blocked_by_bandit: number;
  skip_rate_pct: number;
  actual_win_rate_pct: number;
  avg_pred_prob_pct: number;
  calibration_error_pct: number;
  adverse_selection_count: number;
  adverse_selection_rate_pct: number;
}

interface BucketSnapshot {
  bucket_id: string;
  vol_regime: string;
  time_regime: string;
  w_k: number;
  state: 'ALLOW' | 'THROTTLE' | 'SOFT_BAN';
  min_edge_k: number;
  sample_count: number;
  probe_count: number;
  consecutive_pos_probes: number;
  adverse_count: number;
}

interface EvalTelemetry {
  eval_ts: number;
  window_id: string;
  time_remaining_s: number;
  spot_usd: number;
  basis_bn_cb: number;
  strike_k: number;
  mu_twap: number;
  t_eff_s: number;
  sigma_eff: number;
  vol_quantile: number;
  up_p_fair: number;
  up_best_ask: number | null;
  up_ev: number | null;
  dn_p_fair: number;
  dn_best_ask: number | null;
  dn_ev: number | null;
  status_reason: string;
}

interface PaperPayload {
  mode: string;
  strategy_version?: string;
  uptime_secs: number;
  initial_bankroll: number;
  calibration_version: string;
  spot_mid: number;
  spot_spread: number;
  basis_bn_cb?: number | null;
  sigma_ewma: number;
  vol_quantile: number;
  last_eval?: EvalTelemetry | null;
  feed_health: {
    binance_ok: boolean;
    coinbase_ok: boolean;
    polymarket_ok: boolean;
    all_healthy: boolean;
    status: string;
  };
  watchdog: {
    kill_switch_active: boolean;
    trigger_reason: string | null;
    daily_drawdown_pct: number;
    consecutive_losses: number;
  };
  gates: GateStatus[];
  all_gates_passed: boolean;
  plan_c: LedgerMetrics;
  plan_b: LedgerMetrics;
  buckets: BucketSnapshot[];
}

const DEFAULT_API = (
  import.meta.env.VITE_SHADOW_API_URL || ''
).replace(/\/+$/, '');

function loadApiBase(): string {
  try {
    const saved = window.localStorage.getItem('shadow_api_url');
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    // ignore
  }
  return DEFAULT_API;
}

export function ShadowPaperPanel() {
  const [apiBase, setApiBase] = useState<string>(loadApiBase);
  const [draftUrl, setDraftUrl] = useState<string>(loadApiBase);
  const [data, setData] = useState<PaperPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const fetchSnapshot = async (base: string) => {
    if (!base) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${base}/paper.json`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: PaperPayload = await res.json();
      setData(json);
      setError(null);
      } catch (err) {
      setError(
        err instanceof Error ? err.message : '無法連線至 Fly.io 後端'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSnapshot(apiBase);
    if (!apiBase) return;
    const id = window.setInterval(() => fetchSnapshot(apiBase), 3000);
    return () => window.clearInterval(id);
  }, [apiBase]);

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftUrl.trim().replace(/\/+$/, '');
    setApiBase(cleaned);
    try {
      window.localStorage.setItem('shadow_api_url', cleaned);
    } catch {
      // ignore
    }
  };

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
              Fly.io Rust 影子引擎連線
            </div>
            <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
              唯讀隔離模式（SHADOW_READ_ONLY），僅讀取 /paper.json
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveUrl} className="flex w-full items-center gap-2 sm:w-auto">
          <input
            type="url"
            value={draftUrl}
            onChange={(e) => setDraftUrl(e.target.value)}
            placeholder="https://pm-btc5m-shadow.fly.dev"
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
              onClick={() => fetchSnapshot(apiBase)}
              aria-label="重新整理"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-900/[0.08] text-slate-500 transition-colors hover:bg-slate-900/[0.05] dark:border-white/[0.08] dark:text-[#8B92A5] dark:hover:bg-white/[0.06]"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? 'animate-spin text-[#3B82F6]' : ''}`}
              />
            </button>
          )}
        </form>
      </div>

      {/* Empty or Error state */}
      {!apiBase && (
        <div className="bento-card flex flex-col items-center justify-center gap-2 p-10 text-center">
          <Activity className="h-8 w-8 text-[#3B82F6]" />
          <div className="text-[15px] font-semibold text-slate-900 dark:text-white">
            尚未設定 Fly.io 後端網址
          </div>
          <p className="max-w-md text-[13px] text-slate-500 dark:text-[#8B92A5]">
            請將 pm-btc5m-shadow 部署至 Fly.io 後，於上方貼上服務網址（或設定環境變數
            <code className="mx-1 rounded bg-slate-900/[0.06] px-1.5 py-0.5 text-[12px] dark:bg-white/[0.08]">
              VITE_SHADOW_API_URL
            </code>
            ）。
          </p>
        </div>
      )}

      {error && apiBase && (
        <div className="bento-card flex items-center gap-3 border-amber-500/30 p-4 text-[13px] text-amber-600 dark:text-amber-400">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>連線失敗（{error}），請確認 Fly.io 服務已啟動且允許 CORS。</span>
        </div>
      )}

      {data && (
        <>
          {/* Live Status Strip */}
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <div className="bento-card p-4">
              <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">BTC/USD 中價</div>
              <div className="tabular-nums mt-1 text-[22px] font-bold text-slate-900 dark:text-white">
                ${data.spot_mid > 0 ? data.spot_mid.toFixed(2) : '--'}
              </div>
              <div className="tabular-nums mt-0.5 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                價差 ${data.spot_spread.toFixed(2)}
                {typeof data.basis_bn_cb === 'number'
                  ? ` · 基差 ${data.basis_bn_cb >= 0 ? '+' : ''}${data.basis_bn_cb.toFixed(1)}`
                  : ''}
              </div>
            </div>

            <div className="bento-card p-4">
              <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">行情保護狀態</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-[14px] font-semibold">
                {data.feed_health.all_healthy ? (
                  <span className="inline-flex items-center gap-1.5 text-[#059669] dark:text-[#34D399]">
                    <ShieldCheck className="h-4 w-4" />
                    正常
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="h-4 w-4" />
                    {data.feed_health.status}
                  </span>
                )}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                BN:{data.feed_health.binance_ok ? 'OK' : '--'} / CB:
                {data.feed_health.coinbase_ok ? 'OK' : '--'} / PM:
                {data.feed_health.polymarket_ok ? 'OK' : '--'}
              </div>
            </div>

            <div className="bento-card p-4">
              <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">Hard Watchdog</div>
              <div className="mt-1.5 text-[14px] font-semibold">
                {data.watchdog.kill_switch_active ? (
                  <span className="text-rose-500">已鎖定熔斷</span>
                ) : (
                  <span className="text-[#059669] dark:text-[#34D399]">保護中</span>
                )}
              </div>
              <div className="tabular-nums mt-1 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                連虧 {data.watchdog.consecutive_losses} | 日回撤{' '}
                {(data.watchdog.daily_drawdown_pct * 100).toFixed(2)}%
              </div>
            </div>

            <div className="bento-card p-4">
              <div className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
                {data.strategy_version || data.calibration_version}
              </div>
              <div className="mt-1 truncate text-[15px] font-bold text-slate-900 dark:text-white">
                {data.calibration_version}
              </div>
              <div className="tabular-nums mt-1 text-[11px] text-slate-500 dark:text-[#8B92A5]">
                σ {(data.sigma_ewma * 100).toFixed(4)}% · 分位{' '}
                {(data.vol_quantile * 100).toFixed(0)}%
              </div>
            </div>
          </div>

          {/* Live TWAP60 Evaluation Telemetry */}
          {data.last_eval && (
            <div className="bento-card flex flex-col gap-2 p-4 text-[12.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">
                  即時評估診斷 · {data.last_eval.window_id}
                </span>
                <span className="tabular-nums rounded-full bg-[#3B82F6]/[0.12] px-2.5 py-0.5 text-[11.5px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
                  {data.last_eval.status_reason}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 tabular-nums text-slate-600 dark:text-[#CBD5E1] sm:grid-cols-4">
                <div>
                  <span className="text-slate-400 dark:text-[#8B92A5]">剩餘 / T_eff：</span>
                  {data.last_eval.time_remaining_s.toFixed(0)}s / {data.last_eval.t_eff_s.toFixed(1)}s
                </div>
                <div>
                  <span className="text-slate-400 dark:text-[#8B92A5]">基準 K：</span>$
                  {data.last_eval.strike_k.toFixed(2)}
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
          )}

          {/* 4 Launch Gates */}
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

          {/* Plan B vs Plan C Table */}
          <div className="bento-card overflow-x-auto p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-slate-900 dark:text-white">
              方案 B（純公式對照）vs 方案 C（軟封禁 + 硬熔斷）
            </h2>
            <table className="w-full min-w-[480px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-slate-900/[0.08] text-slate-500 dark:border-white/[0.06] dark:text-[#8B92A5]">
                  <th className="py-2.5 font-medium">指標</th>
                  <th className="py-2.5 font-medium">方案 B（對照）</th>
                  <th className="py-2.5 font-medium">方案 C（主帳本）</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/[0.05] tabular-nums dark:divide-white/[0.05]">
                <tr>
                  <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">總成交筆數</td>
                  <td className="py-2.5 font-medium">{data.plan_b.filled_trades}</td>
                  <td className="py-2.5 font-semibold text-[#3B82F6]">{data.plan_c.filled_trades}</td>
                </tr>
                <tr>
                  <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">跳過率 (Skip Rate)</td>
                  <td className="py-2.5">{data.plan_b.skip_rate_pct.toFixed(1)}%</td>
                  <td className="py-2.5">{data.plan_c.skip_rate_pct.toFixed(1)}%</td>
                </tr>
                <tr>
                  <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">實際勝率 / 預測勝率</td>
                  <td className="py-2.5">
                    {data.plan_b.actual_win_rate_pct.toFixed(1)}% /{' '}
                    {data.plan_b.avg_pred_prob_pct.toFixed(1)}%
                  </td>
                  <td className="py-2.5">
                    {data.plan_c.actual_win_rate_pct.toFixed(1)}% /{' '}
                    {data.plan_c.avg_pred_prob_pct.toFixed(1)}%
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">校準誤差 (ECE)</td>
                  <td className="py-2.5">{data.plan_b.calibration_error_pct.toFixed(2)}%</td>
                  <td className="py-2.5">{data.plan_c.calibration_error_pct.toFixed(2)}%</td>
                </tr>
                <tr>
                  <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">逆向選擇中招率</td>
                  <td className="py-2.5">{data.plan_b.adverse_selection_rate_pct.toFixed(1)}%</td>
                  <td className="py-2.5">{data.plan_c.adverse_selection_rate_pct.toFixed(1)}%</td>
                </tr>
                <tr>
                  <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">攔截劣勢訊號</td>
                  <td className="py-2.5">{data.plan_b.blocked_by_bandit}</td>
                  <td className="py-2.5 font-medium">{data.plan_c.blocked_by_bandit}</td>
                </tr>
                <tr>
                  <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">累計淨利 (USD)</td>
                  <td className="py-2.5">${data.plan_b.net_pnl.toFixed(2)}</td>
                  <td className="py-2.5 font-semibold">${data.plan_c.net_pnl.toFixed(2)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">最大回撤 (USD)</td>
                  <td className="py-2.5">${data.plan_b.max_drawdown_usd.toFixed(2)}</td>
                  <td className="py-2.5">${data.plan_c.max_drawdown_usd.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* 6-Bucket Bandit Snapshot */}
          <div className="bento-card overflow-x-auto p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-slate-900 dark:text-white">
              6 狀態桶 Contextual Bandit 即時信任度
            </h2>
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-slate-900/[0.08] text-slate-500 dark:border-white/[0.06] dark:text-[#8B92A5]">
                  <th className="py-2.5 font-medium">桶 ID</th>
                  <th className="py-2.5 font-medium">波動分位</th>
                  <th className="py-2.5 font-medium">剩餘時間</th>
                  <th className="py-2.5 font-medium">W_k</th>
                  <th className="py-2.5 font-medium">燈號</th>
                  <th className="py-2.5 font-medium">有效 Min_Edge</th>
                  <th className="py-2.5 font-medium">樣本 / 探針</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/[0.05] tabular-nums dark:divide-white/[0.05]">
                {data.buckets.map((b) => (
                  <tr key={b.bucket_id}>
                    <td className="py-2.5 font-medium">{b.bucket_id}</td>
                    <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">{b.vol_regime}</td>
                    <td className="py-2.5 text-slate-500 dark:text-[#8B92A5]">{b.time_regime}</td>
                    <td className="py-2.5 font-semibold">{b.w_k.toFixed(2)}</td>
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
                    <td className="py-2.5">{(b.min_edge_k * 100).toFixed(2)}%</td>
                    <td className="py-2.5">
                      {b.sample_count} / {b.probe_count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
