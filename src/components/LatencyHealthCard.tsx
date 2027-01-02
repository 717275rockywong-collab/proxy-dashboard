import { Activity, Cpu, Gauge, Wifi } from 'lucide-react';
import type { ExecutionLatencyTelemetry, PaperPayload } from '../types/paper';
import { fmtFixed } from '../utils/format';

interface LatencyHealthCardProps {
  executionLatency: ExecutionLatencyTelemetry | null | undefined;
  feedHealth: PaperPayload['feed_health'];
  evalLatencyUs?: number;
}

function fmtAge(ms?: number): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '--';
  return `${Math.round(ms)}ms`;
}

function feedBadgeCls(ok?: boolean): string {
  if (ok === true) return 'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]';
  if (ok === false) return 'bg-rose-500/12 text-rose-500';
  return 'bg-slate-900/[0.06] text-slate-500 dark:bg-white/[0.07] dark:text-[#9CA3AF]';
}

export function LatencyHealthCard({
  executionLatency,
  feedHealth,
  evalLatencyUs,
}: LatencyHealthCardProps) {
  const probe = executionLatency?.probe;
  const last = executionLatency?.last_order;
  const isLiveProbe = probe?.status === 'LIVE';
  const totalMs = typeof last?.total_ms === 'number' && Number.isFinite(last.total_ms) ? last.total_ms : 0;

  const pct = (part: number) =>
    totalMs > 0 && Number.isFinite(part) && part > 0 ? Math.max(0.5, (part / totalMs) * 100) : 0;

  return (
    <section
      id="latency-health-card"
      aria-label="真實延遲與網路健康"
      className="bento-card flex flex-col gap-4 p-5"
    >
      {/* Top Row: Title + Live Probe Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3B82F6]/12 text-[#2563EB] dark:bg-[#3B82F6]/18 dark:text-[#60A5FA]">
            <Gauge className="h-4 w-4" strokeWidth={2} />
          </div>
          <div>
            <h2 className="text-[14.5px] font-semibold text-slate-900 dark:text-white">
              真實延遲與網路健康（三段式執行模擬）
            </h2>
            <p className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
              Fly 法蘭克福實測 CLOB RTT ＋ EIP-712 簽名 ＋ 撮合排隊與長尾尖峰
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
              !probe
                ? 'bg-slate-900/[0.06] text-slate-500 dark:bg-white/[0.07] dark:text-[#9CA3AF]'
                : isLiveProbe
                  ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                  : 'bg-amber-500/[0.14] text-amber-700 dark:text-amber-300'
            }`}
          >
            <Wifi className="h-3 w-3" />
            CLOB 探針：{probe ? probe.status : '待連線'}
          </span>
          {typeof evalLatencyUs === 'number' && Number.isFinite(evalLatencyUs) && evalLatencyUs > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/[0.05] px-2.5 py-0.5 tabular-nums text-[11.5px] font-medium text-slate-600 dark:bg-white/[0.06] dark:text-[#CBD5E1]">
              <Cpu className="h-3 w-3 text-[#3B82F6]" />
              評估 {evalLatencyUs >= 1000 ? `${(evalLatencyUs / 1000).toFixed(2)}ms` : `${Math.round(evalLatencyUs)}µs`}
            </span>
          )}
        </div>
      </div>

      {/* Middle Row: 4 Metric Tiles */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="bento-subcard flex flex-col gap-1 px-3.5 py-3">
          <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
            法蘭克福 → CLOB RTT
          </span>
          <span className="tabular-nums text-[20px] font-bold leading-tight text-slate-900 dark:text-white">
            {probe?.ewma_rtt_ms != null && Number.isFinite(probe.ewma_rtt_ms)
              ? `${fmtFixed(probe.ewma_rtt_ms, 1)}ms`
              : '--'}
          </span>
          <span className="tabular-nums text-[11px] text-slate-500 dark:text-[#8B92A5]">
            {probe && probe.samples > 0
              ? `區間 ${fmtFixed(probe.min_rtt_ms, 0)}–${fmtFixed(probe.max_rtt_ms, 0)}ms · ${probe.samples}次 (錯${probe.failures})`
              : '每 25s 唯讀 GET /time'}
          </span>
        </div>

        <div className="bento-subcard flex flex-col gap-1 px-3.5 py-3">
          <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
            模擬執行延遲 (p50 / p95)
          </span>
          <span className="tabular-nums text-[20px] font-bold leading-tight text-slate-900 dark:text-white">
            {executionLatency && executionLatency.sample_count > 0
              ? `${fmtFixed(executionLatency.p50_ms, 0)} / ${fmtFixed(executionLatency.p95_ms, 0)}ms`
              : '--'}
          </span>
          <span className="tabular-nums text-[11px] text-slate-500 dark:text-[#8B92A5]">
            {executionLatency && executionLatency.sample_count > 0
              ? `平均 ${fmtFixed(executionLatency.avg_total_ms, 0)}ms · 共 ${executionLatency.sample_count} 單`
              : '等待首筆模擬訂單'}
          </span>
        </div>

        <div className="bento-subcard flex flex-col gap-1 px-3.5 py-3">
          <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
            擁塞長尾尖峰次數
          </span>
          <span className="tabular-nums text-[20px] font-bold leading-tight text-slate-900 dark:text-white">
            {executionLatency ? `${executionLatency.tail_spike_count} 次` : '--'}
          </span>
          <span className="tabular-nums text-[11px] text-slate-500 dark:text-[#8B92A5]">
            {executionLatency && executionLatency.sample_count > 0
              ? `觸發率 ${fmtFixed((executionLatency.tail_spike_count / executionLatency.sample_count) * 100, 1)}%（目標 ~10%）`
              : '10% 機率 +100–250ms'}
          </span>
        </div>

        <div className="bento-subcard flex flex-col gap-1 px-3.5 py-3">
          <span className="inline-flex items-center gap-1 text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
            <Activity className="h-3 w-3 text-[#10B981]" />
            三路行情源延遲
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums text-[12px] font-semibold">
            <span className={`rounded-md px-1.5 py-0.5 ${feedBadgeCls(feedHealth?.binance_ok)}`}>
              BN {fmtAge(feedHealth?.binance_age_ms)}
            </span>
            <span className={`rounded-md px-1.5 py-0.5 ${feedBadgeCls(feedHealth?.coinbase_ok)}`}>
              CB {fmtAge(feedHealth?.coinbase_age_ms)}
            </span>
            <span className={`rounded-md px-1.5 py-0.5 ${feedBadgeCls(feedHealth?.polymarket_ok)}`}>
              PM {fmtAge(feedHealth?.polymarket_age_ms)}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-[#8B92A5]">
            狀態：{feedHealth?.status ?? '待連線'}
          </span>
        </div>
      </div>

      {/* Bottom Row: Latest Simulated Order Breakdown Bar */}
      {last && (
        <div className="bento-subcard flex flex-col gap-2 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="font-medium text-slate-700 dark:text-[#E5E7EB]">
              最近一單延遲拆解（
              {last.action === 'CancelOrder' ? 'Maker 撤單 HMAC' : '新單 EIP-712'}
              ）
            </span>
            <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
              總計 {last.total_ms}ms
              <span className="ml-2 font-normal text-slate-500 dark:text-[#8B92A5]">
                簽 {last.sign_ms}ms · 送 {last.submit_ms}ms · 排 {last.queue_ms}ms · 尾{' '}
                {last.tail_ms}ms
              </span>
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.08]">
            {last.sign_ms > 0 && (
              <div
                style={{ width: `${pct(last.sign_ms)}%` }}
                className="bg-violet-500"
                title={`簽名 ${last.sign_ms}ms`}
              />
            )}
            {last.submit_ms > 0 && (
              <div
                style={{ width: `${pct(last.submit_ms)}%` }}
                className="bg-[#3B82F6]"
                title={`遞交 ${last.submit_ms}ms`}
              />
            )}
            {last.queue_ms > 0 && (
              <div
                style={{ width: `${pct(last.queue_ms)}%` }}
                className="bg-[#14B8A6]"
                title={`撮合排隊 ${last.queue_ms}ms`}
              />
            )}
            {last.tail_ms > 0 && (
              <div
                style={{ width: `${pct(last.tail_ms)}%` }}
                className="bg-amber-500"
                title={`長尾尖峰 ${last.tail_ms}ms`}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
