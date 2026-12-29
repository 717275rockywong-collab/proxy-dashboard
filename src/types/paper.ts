export type LedgerType = 'plan_c' | 'plan_b' | 'probe' | 'maker';

export type BucketState = 'ALLOW' | 'THROTTLE' | 'SOFT_BAN';

export interface GateStatus {
  id: string;
  label: string;
  current_display: string;
  target_display: string;
  passed: boolean;
}

export interface LedgerMetrics {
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
  binned_ece_pct?: number;
  adverse_selection_count: number;
  adverse_selection_rate_pct: number;
}

export interface BucketSnapshot {
  bucket_id: string;
  vol_regime?: string;
  time_regime?: string;
  w_k: number;
  state: BucketState;
  min_edge_k: number;
  sample_count: number;
  probe_count?: number;
  consecutive_pos_probes?: number;
  adverse_count?: number;
}

export interface RecentTradeRow {
  trade_uid: string;
  ledger_type: string;
  window_id: string;
  direction: string;
  bucket_id: string;
  fill_status: string;
  fill_price_vwap?: number | null;
  p_true: number;
  ev_at_sig: number;
  net_pnl?: number | null;
  attribution?: string | null;
  signal_ts: number;
}

export interface SystemEventRow {
  event_ts: number;
  category: string;
  severity: string;
  summary: string;
}

export interface EvalTelemetry {
  eval_ts: number;
  window_id: string;
  time_remaining_s: number;
  spot_usd: number;
  basis_bn_cb: number;
  strike_k: number;
  official_strike_locked?: boolean;
  chainlink_basis_offset?: number | null;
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

export interface WindowSummary {
  window_id?: string;
  strike_k?: number | null;
  official_strike_locked?: boolean;
  time_remaining_s?: number;
  up_best_ask?: number | null;
  down_best_ask?: number | null;
}

export interface NotificationTelemetry {
  discord_enabled: boolean;
  discord_webhook_masked?: string | null;
  config_source?: string;
  admin_token_required?: boolean;
  bark_enabled?: boolean;
  ntfy_enabled?: boolean;
  notify_on_fill: boolean;
  notify_on_settle: boolean;
  notify_on_alert: boolean;
  summary_interval_mins: number;
  sent_count: number;
  failed_count: number;
}

export interface PaperPayload {
  mode?: string;
  strategy_version?: string;
  ledger_epoch?: string;
  uptime_secs?: number;
  eval_latency_us?: number;
  notifications?: NotificationTelemetry | null;
  initial_bankroll?: number;
  calibration_version?: string;
  spot_mid?: number;
  spot_spread?: number;
  basis_bn_cb?: number | null;
  sigma_ewma?: number;
  vol_quantile?: number;
  active_window?: WindowSummary | null;
  last_eval?: EvalTelemetry | null;
  feed_health?: {
    binance_ok: boolean;
    coinbase_ok: boolean;
    polymarket_ok: boolean;
    all_healthy: boolean;
    status: string;
    binance_age_ms?: number;
    coinbase_age_ms?: number;
    polymarket_age_ms?: number;
  };
  watchdog?: {
    kill_switch_active: boolean;
    trigger_reason?: string | null;
    daily_start_bankroll?: number;
    daily_peak_bankroll?: number;
    daily_drawdown_pct: number;
    consecutive_losses: number;
  };
  gates?: GateStatus[];
  all_gates_passed?: boolean;
  plan_c?: LedgerMetrics;
  plan_b?: LedgerMetrics;
  probe?: LedgerMetrics;
  maker?: LedgerMetrics;
  buckets?: BucketSnapshot[];
  recent_trades?: RecentTradeRow[];
  recent_maker_trades?: RecentTradeRow[];
  recent_events?: SystemEventRow[];
}
