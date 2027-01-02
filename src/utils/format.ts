import type { ActiveConfigSummary } from '../types/paper';

export function safeFinite(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

export function fmtFixed(val: unknown, digits = 2, fallback = '--'): string {
  return typeof val === 'number' && Number.isFinite(val) ? val.toFixed(digits) : fallback;
}

export function formatSignedUsd(val: unknown, digits = 2): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
  const abs = Math.abs(val).toFixed(digits);
  if (val > 0) return `+$${abs}`;
  if (val < 0) return `-$${abs}`;
  return `$${abs}`;
}

export function formatSignedPct(val: unknown, digits = 2): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}%`;
}

export function formatFeePct(rate: unknown): string {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return '--';
  const pct = rate * 100;
  return Number.isInteger(pct) ? `${pct.toFixed(0)}%` : `${pct.toFixed(2)}%`;
}

export function parseBackendMajorVersion(version?: string | null): number {
  if (!version) return 0;
  const match = version.match(/\bv(\d+)(?:\.\d+)?/i);
  if (!match) return 0;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) ? n : 0;
}

export function parseBackendVersionLabel(version?: string | null): string | null {
  if (!version) return null;
  const match = version.match(/\b(v\d+(?:\.\d+)?)/i);
  return match ? match[1].toLowerCase() : null;
}

export function isModernTwapBackend(version?: string | null): boolean {
  if (!version) return false;
  return (
    parseBackendMajorVersion(version) >= 9 ||
    version.includes('twap5') ||
    version.includes('twap-lock')
  );
}

export function mergeActiveConfig(
  incoming: Partial<ActiveConfigSummary> | null | undefined,
  defaults: ActiveConfigSummary,
): ActiveConfigSummary {
  if (!incoming) return defaults;
  const merged = { ...defaults } as Record<string, unknown>;
  for (const [key, value] of Object.entries(incoming)) {
    if (value !== undefined && value !== null) {
      merged[key] = value;
    }
  }
  return merged as unknown as ActiveConfigSummary;
}
