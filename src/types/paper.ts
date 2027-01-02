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
  brier_model?: number | null;
  brier_market?: number | null;
  brier_edge?: number | null;
  t_stat?: number | null;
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
  latency_ms?: number | null;
  skip_reason?: string | null;
  best_ask_at_sig?: number | null;
  p_true_at_fill?: number | null;
  realized_slippage?: number | null;
  taker_fee?: number | null;
  shares?: number | null;
  notional_usd?: number | null;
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

export interface ExecutionLatencyBreakdown {
  action: 'NewOrder' | 'CancelOrder' | string;
  sign_ms: number;
  submit_ms: number;
  queue_ms: number;
  tail_ms: number;
  total_ms: number;
  live_rtt_ms?: number | null;
  rtt_source: string;
}

export interface ClobRttProbeState {
  enabled: boolean;
  status: 'LIVE' | 'FALLBACK' | 'DISABLED' | string;
  last_rtt_ms?: number | null;
  ewma_rtt_ms?: number | null;
  min_rtt_ms?: number | null;
  max_rtt_ms?: number | null;
  samples: number;
  failures: number;
  last_probe_ts?: number | null;
}

export interface ExecutionLatencyTelemetry {
  model: string;
  probe: ClobRttProbeState;
  sample_count: number;
  avg_total_ms: number;
  p50_ms: number;
  p95_ms: number;
  tail_spike_count: number;
  last_order?: ExecutionLatencyBreakdown | null;
}

export interface ExtraAssetSummary {
  asset: string;
  healthy?: boolean;
  spot_mid?: number | null;
  spot_spread?: number | null;
  sigma_ewma?: number | null;
  vol_quantile?: number | null;
  window_id?: string | null;
  strike_k?: number | null;
  official_strike_locked?: boolean;
  time_remaining_s?: number | null;
  up_best_ask?: number | null;
  down_best_ask?: number | null;
  last_eval?: EvalTelemetry | null;
}

export interface LiveExecutionStatusSummary {
  enabled: boolean;
  armed?: boolean;
  mode?: string;
  disarm_reason?: string | null;
  wallet_masked?: string | null;
  max_order_usd?: number;
  max_daily_loss_usd?: number;
  daily_realized_pnl_usd?: number;
  open_exposure_usd?: number;
  ambiguous_count?: number;
  submitted_count?: number;
  filled_count?: number;
  rejected_count?: number;
  skipped_count?: number;
  last_error?: string | null;
}

export interface ActiveConfigSummary {
  market_asset?: string;
  extra_market_assets?: string[];
  taker_fee_rate?: number;
  window_min_secs: number;
  window_max_secs: number;
  price_min: number;
  price_max: number;
  high_price_max_secs: number;
  student_t_df: number;
  student_t_scale_mode: string;
  pricing_dist?: string;
  vol_model?: string;
  sigma_min?: number;
  har_rv_floor: boolean;
  oracle_noise_usd: number;
  oracle_noise_bps: number;
  base_edge: number;
  pre_twap_min_edge?: number;
  value_min_edge: number;
  min_roi_pct: number;
  market_prior_alpha: number;
  market_prior_mode?: string;
  max_model_market_divergence: number;
  max_entry_spread?: number;
  entry_confirm_secs?: number;
  entry_min_obi?: number;
  entry_obi_min_depth?: number;
  max_ask_drop_2s: number;
  max_adverse_fill_drop: number;
  max_adverse_fill_slippage: number;
  vol_shock_ratio_max: number;
  kelly_multiplier: number;
  max_exposure_pct: number;
  max_value_exposure_pct: number;
  max_high_price_exposure_pct: number;
  max_bucket_exposure_pct?: number;
  max_trades_per_bucket?: number;
  maker_enabled?: boolean;
  maker_min_margin: number;
  maker_max_secs: number;
  maker_min_p_true: number;
  maker_price_min?: number;
  maker_price_max: number;
  maker_rebate_rate: number;
  maker_min_spread?: number;
  maker_two_sided?: boolean;
  maker_lot_shares?: number;
  maker_min_fv_edge?: number;
  maker_fill_cooldown_secs?: number;
  perp_guard_enabled?: boolean;
  latency_min_ms: number;
  latency_max_ms: number;
  sign_latency_min_ms: number;
  sign_latency_max_ms: number;
  submit_latency_min_ms: number;
  submit_latency_max_ms: number;
  queue_latency_min_ms: number;
  queue_latency_max_ms: number;
  tail_spike_prob: number;
  tail_spike_min_ms: number;
  tail_spike_max_ms: number;
  clob_rtt_probe_enabled: boolean;
  watchdog_enabled?: boolean;
  watchdog_max_daily_drawdown_pct: number;
  watchdog_max_consec_losses: number;
  watchdog_consec_cooldown_mins?: number;
  live_trading_enabled?: boolean;
  live_min_trades?: number;
  live_max_order_usd?: number;
  live_daily_max_loss_usd?: number;
  live_daily_max_notional_usd?: number;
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
  execution_latency?: ExecutionLatencyTelemetry | null;
  notifications?: NotificationTelemetry | null;
  active_config?: Partial<ActiveConfigSummary> | null;
  extra_assets?: ExtraAssetSummary[] | null;
  live_status?: LiveExecutionStatusSummary | null;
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
    enabled?: boolean;
    enabled_overridden?: boolean;
    max_daily_drawdown_pct?: number;
    max_consec_losses?: number;
    consec_cooldown_mins?: number;
    kill_switch_active: boolean;
    trigger_reason?: string | null;
    trigger_kind?: string | null;
    triggered_at_ts?: number | null;
    auto_reset_count?: number;
    daily_start_bankroll?: number;
    daily_peak_bankroll?: number;
    daily_drawdown_pct: number;
    consecutive_losses: number;
    day_utc?: string;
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
