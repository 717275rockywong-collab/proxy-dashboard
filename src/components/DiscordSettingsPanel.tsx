import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Save,
  Send,
  Unlink,
} from 'lucide-react';
import { ToggleSwitch } from './ToggleSwitch';
import type { NotificationTelemetry } from '../types/paper';
import {
  getOriginKey,
  getSavedAdminTokenForBase,
  isAllowedBackendUrl,
  saveAdminTokenForBase,
} from '../utils/auth';

interface DiscordSettingsPanelProps {
  apiBase: string;
  onUpdateApiBase: (nextBase: string) => void;
  notifications: NotificationTelemetry | null | undefined;
  backendConnected: boolean;
  onRefreshLive: () => void;
}

const SUMMARY_OPTIONS: Array<{ mins: number; label: string }> = [
  { mins: 0, label: '停用' },
  { mins: 60, label: '每 1 小時' },
  { mins: 120, label: '每 2 小時' },
  { mins: 240, label: '每 4 小時' },
  { mins: 480, label: '每 8 小時' },
  { mins: 1440, label: '每日 (24h)' },
];

const DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:(?:canary|ptb)\.discord\.com|discord(?:app)?\.com)\/api(?:\/v10)?\/webhooks\/\d{10,}\/[A-Za-z0-9._-]{20,}(?:\?.*)?$/i;

export function DiscordSettingsPanel({
  apiBase,
  onUpdateApiBase,
  notifications,
  backendConnected,
  onRefreshLive,
}: DiscordSettingsPanelProps) {
  const [backendDraft, setBackendDraft] = useState(apiBase);
  const [webhookInput, setWebhookInput] = useState('');
  const [showWebhook, setShowWebhook] = useState(false);

  const [adminToken, setAdminToken] = useState(() => getSavedAdminTokenForBase(apiBase));
  const [showAdminInputOverride, setShowAdminInputOverride] = useState<boolean | null>(null);
  const showAdminInput =
    showAdminInputOverride ?? Boolean(notifications?.admin_token_required);

  const [notifyFillDraft, setNotifyFillDraft] = useState<boolean | null>(null);
  const [notifySettleDraft, setNotifySettleDraft] = useState<boolean | null>(null);
  const [notifyAlertDraft, setNotifyAlertDraft] = useState<boolean | null>(null);
  const [summaryMinsDraft, setSummaryMinsDraft] = useState<number | null>(null);

  const notifyFill = notifyFillDraft ?? notifications?.notify_on_fill ?? true;
  const notifySettle = notifySettleDraft ?? notifications?.notify_on_settle ?? true;
  const notifyAlert = notifyAlertDraft ?? notifications?.notify_on_alert ?? true;
  const summaryMins = summaryMinsDraft ?? notifications?.summary_interval_mins ?? 240;

  const setNotifyFill = (v: boolean) => setNotifyFillDraft(v);
  const setNotifySettle = (v: boolean) => setNotifySettleDraft(v);
  const setNotifyAlert = (v: boolean) => setNotifyAlertDraft(v);
  const setSummaryMins = (v: number) => setSummaryMinsDraft(v);
  const setShowAdminInput = (v: boolean | ((prev: boolean) => boolean)) =>
    setShowAdminInputOverride((prev) =>
      typeof v === 'function'
        ? v(prev ?? Boolean(notifications?.admin_token_required))
        : v
    );

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const clearReqTimer = () => {
    if (timeoutRef.current != null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };
  useEffect(() => {
    return () => {
      clearReqTimer();
      abortRef.current?.abort();
    };
  }, []);

  const cleanedBase = apiBase.trim().replace(/\/+$/, '');
  const trimmedWebhook = webhookInput.trim();
  const webhookFormatInvalid =
    trimmedWebhook.length > 0 && !DISCORD_WEBHOOK_RE.test(trimmedWebhook);

  const buildAuthHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const tok = adminToken.trim();
    if (tok) {
      headers['X-Admin-Token'] = tok;
    }
    return headers;
  };

  const persistAdminToken = (val: string) => {
    setAdminToken(val);
    saveAdminTokenForBase(cleanedBase, val);
  };

  const handleApplyBackendUrl = () => {
    const next = backendDraft.trim().replace(/\/+$/, '');
    if (next && !isAllowedBackendUrl(next)) {
      setFeedback({
        kind: 'error',
        text: '後端網址必須使用 https://（本機測試可允許 http://localhost 或 http://127.0.0.1）',
      });
      return;
    }
    const nextOrigin = getOriginKey(next);
    const curOrigin = getOriginKey(cleanedBase);
    if (nextOrigin !== curOrigin) {
      setWebhookInput('');
      setShowWebhook(false);
      setAdminToken(getSavedAdminTokenForBase(next));
      setNotifyFillDraft(null);
      setNotifySettleDraft(null);
      setNotifyAlertDraft(null);
      setSummaryMinsDraft(null);
    }
    onUpdateApiBase(next);
    setFeedback({
      kind: 'success',
      text: next ? `已更新後端連線位址：${next}` : '已清除後端連線位址',
    });
  };

  const startRequest = () => {
    clearReqTimer();
    abortRef.current?.abort();
    const ctrl = new AbortController();
    let timedOut = false;
    abortRef.current = ctrl;
    timeoutRef.current = window.setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, 10000);
    return { ctrl, isTimedOut: () => timedOut };
  };

  const handleSaveConfig = async () => {
    if (!cleanedBase) {
      setFeedback({ kind: 'error', text: '請先填寫並套用法蘭克福影子後端網址' });
      return;
    }
    if (!isAllowedBackendUrl(cleanedBase)) {
      setFeedback({ kind: 'error', text: '基於安全限制，拒絕向非 HTTPS 後端送出設定或 Token' });
      return;
    }
    if (webhookFormatInvalid) {
      setFeedback({
        kind: 'error',
        text: 'Discord Webhook 格式不正確（必須為 https://discord.com/api/webhooks/數字ID/Token）',
      });
      return;
    }

    const { ctrl, isTimedOut } = startRequest();
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        notify_on_fill: notifyFill,
        notify_on_settle: notifySettle,
        notify_on_alert: notifyAlert,
        summary_interval_mins: summaryMins,
      };
      if (trimmedWebhook) {
        payload.discord_webhook_url = trimmedWebhook;
      }

      const res = await fetch(`${cleanedBase}/api/notifications/config`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });

      if (res.status === 404) {
        setFeedback({
          kind: 'error',
          text: '法蘭克福後端尚未升級至支援面板設定嘅版本，請先喺本機執行 git pull origin main && fly deploy',
        });
        return;
      }
      if (res.status === 401) {
        setShowAdminInput(true);
        setFeedback({
          kind: 'error',
          text: '後端需要正確嘅 X-Admin-Token 驗證（HTTP 401），已展開管理密碼輸入欄',
        });
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok !== true) {
        setFeedback({
          kind: 'error',
          text: data?.error || `儲存失敗（HTTP ${res.status}）`,
        });
        return;
      }

      setWebhookInput('');
      setShowWebhook(false);
      setNotifyFillDraft(null);
      setNotifySettleDraft(null);
      setNotifyAlertDraft(null);
      setSummaryMinsDraft(null);
      setFeedback({
        kind: 'success',
        text: data.message || 'Discord 通知設定已儲存至後端並即時生效！',
      });
      onRefreshLive();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (isTimedOut()) {
          setFeedback({ kind: 'error', text: '儲存請求逾時（10s），請確認後端狀態後重試' });
        }
        return;
      }
      setFeedback({
        kind: 'error',
        text: `無法連線至後端：${err instanceof Error ? err.message : '網路錯誤'}`,
      });
    } finally {
      if (abortRef.current === ctrl) {
        clearReqTimer();
        setSaving(false);
      }
    }
  };

  const handleDisconnectDiscord = async () => {
    if (!cleanedBase || !isAllowedBackendUrl(cleanedBase)) return;
    const { ctrl, isTimedOut } = startRequest();
    setDisconnecting(true);
    setFeedback(null);
    try {
      const res = await fetch(`${cleanedBase}/api/notifications/config`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ clear_discord_url: true }),
        signal: ctrl.signal,
      });
      if (res.status === 404) {
        setFeedback({
          kind: 'error',
          text: '法蘭克福後端尚未升級至支援面板設定嘅版本，請先部署後端',
        });
        return;
      }
      if (res.status === 401) {
        setShowAdminInput(true);
        setFeedback({
          kind: 'error',
          text: '中斷失敗：需要正確嘅 X-Admin-Token 驗證（HTTP 401），已展開管理密碼輸入欄',
        });
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok !== true) {
        setFeedback({
          kind: 'error',
          text: data?.error || `中斷連接失敗（HTTP ${res.status}）`,
        });
        return;
      }
      setWebhookInput('');
      setFeedback({ kind: 'success', text: '已中斷後端 Discord Webhook 連線' });
      onRefreshLive();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (isTimedOut()) {
          setFeedback({ kind: 'error', text: '中斷請求逾時（10s），請確認後端狀態後重試' });
        }
        return;
      }
      setFeedback({
        kind: 'error',
        text: `連線失敗：${err instanceof Error ? err.message : '網路錯誤'}`,
      });
    } finally {
      if (abortRef.current === ctrl) {
        clearReqTimer();
        setDisconnecting(false);
      }
    }
  };

  const handleSendTest = async () => {
    if (!cleanedBase) {
      setFeedback({ kind: 'error', text: '請先填寫並套用法蘭克福影子後端網址' });
      return;
    }
    if (!isAllowedBackendUrl(cleanedBase)) {
      setFeedback({ kind: 'error', text: '基於安全限制，拒絕向非 HTTPS 後端送出測試請求' });
      return;
    }
    if (webhookFormatInvalid) {
      setFeedback({
        kind: 'error',
        text: '測試網址格式錯誤（必須為 https://discord.com/api/webhooks/數字ID/Token）',
      });
      return;
    }

    const { ctrl, isTimedOut } = startRequest();
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch(`${cleanedBase}/api/notifications/test`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify(
          trimmedWebhook ? { discord_webhook_url: trimmedWebhook } : {}
        ),
        signal: ctrl.signal,
      });

      if (res.status === 404) {
        setFeedback({
          kind: 'error',
          text: '法蘭克福後端尚未升級至最新通知 API，請先部署後端後再測試',
        });
        return;
      }
      if (res.status === 401) {
        setShowAdminInput(true);
        setFeedback({
          kind: 'error',
          text: '測試失敗：需要正確嘅 X-Admin-Token 驗證（HTTP 401），已展開管理密碼輸入欄',
        });
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok !== true) {
        setFeedback({
          kind: 'error',
          text: data?.error || `發送測試失敗（HTTP ${res.status}）`,
        });
        return;
      }

      setFeedback({
        kind: 'success',
        text: data.message || '測試卡片已成功送達 Discord 頻道！',
      });
      onRefreshLive();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (isTimedOut()) {
          setFeedback({ kind: 'error', text: '測試請求逾時（10s），請確認後端狀態後重試' });
        }
        return;
      }
      setFeedback({
        kind: 'error',
        text: `發送測試失敗：${err instanceof Error ? err.message : '網路錯誤'}`,
      });
    } finally {
      if (abortRef.current === ctrl) {
        clearReqTimer();
        setTesting(false);
      }
    }
  };

  const discordConnected = Boolean(notifications?.discord_enabled);
  const sourceLabel =
    notifications?.config_source === 'UI_PERSISTED'
      ? '面板持久化 (/data/notifier_config.json)'
      : notifications?.config_source === 'ENV_SECRET'
        ? 'Fly Secrets (DISCORD_WEBHOOK_URL)'
        : '尚未設定';

  return (
    <section
      id="discord-settings-panel"
      aria-label="Discord 後端通知設定"
      className="bento-card flex flex-col gap-5 p-5 sm:p-6"
    >
      {/* Header + Live Status */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#5865F2]/15 text-[#5865F2] dark:bg-[#5865F2]/20 dark:text-[#818CF8]">
            <Bell className="h-5 w-5" strokeWidth={1.9} />
          </div>
          <div>
            <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              Discord Webhook 後端連線設定
            </h2>
            <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-[#8B92A5]">
              直接寫入法蘭克福影子後端持久卷並即時生效（無需重啟、不重置帳本、維持{' '}
              <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 text-[11.5px] dark:bg-white/[0.08]">
                SHADOW_READ_ONLY
              </code>
              ）。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${
              !backendConnected
                ? 'bg-slate-900/[0.06] text-slate-500 dark:bg-white/[0.08] dark:text-[#9CA3AF]'
                : discordConnected
                  ? 'bg-[#10B981]/[0.14] text-[#059669] dark:text-[#34D399]'
                  : 'bg-amber-500/[0.14] text-amber-700 dark:text-amber-300'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                !backendConnected
                  ? 'bg-slate-400'
                  : discordConnected
                    ? 'bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.7)]'
                    : 'bg-amber-500'
              }`}
            />
            {!backendConnected
              ? '後端未連線'
              : discordConnected
                ? '已連接 Discord'
                : '尚未連接 Discord'}
          </span>
          {notifications && (
            <span className="rounded-full bg-slate-900/[0.05] px-2.5 py-1 tabular-nums text-[11.5px] font-medium text-slate-600 dark:bg-white/[0.06] dark:text-[#CBD5E1]">
              已送出 {notifications.sent_count} · 失敗 {notifications.failed_count}
            </span>
          )}
        </div>
      </div>

      {/* Step 1: Backend API Endpoint */}
      <div className="bento-subcard flex flex-col gap-2.5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="discord-backend-url"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-700 dark:text-[#E5E7EB]"
          >
            <Link2 className="h-3.5 w-3.5 text-[#3B82F6]" />
            影子後端 API 網址
          </label>
          <span className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
            設定來源：{sourceLabel}
          </span>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="discord-backend-url"
            type="url"
            value={backendDraft}
            onChange={(e) => setBackendDraft(e.target.value)}
            placeholder="https://pm-btc5m-shadow.fly.dev"
            className="h-10 flex-1 rounded-xl border border-slate-900/[0.1] bg-white px-3.5 text-[13px] text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-[#3B82F6] dark:border-white/[0.1] dark:bg-[#0B0D13] dark:text-white dark:placeholder:text-[#64748B]"
          />
          <button
            type="button"
            onClick={handleApplyBackendUrl}
            disabled={backendDraft.trim().replace(/\/+$/, '') === cleanedBase}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-900/[0.1] bg-slate-900/[0.04] px-4 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-900/[0.08] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#E5E7EB] dark:hover:bg-white/[0.1]"
          >
            套用網址
          </button>
        </div>
      </div>

      {/* Step 2: Discord Webhook URL */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="discord-webhook-input"
            className="text-[13px] font-semibold text-slate-800 dark:text-white"
          >
            Discord Webhook URL
          </label>
          {notifications?.discord_webhook_masked && (
            <span className="truncate font-mono text-[11.5px] text-emerald-600 dark:text-emerald-400">
              目前：{notifications.discord_webhook_masked}
            </span>
          )}
        </div>

        <div className="relative flex items-center">
          <input
            id="discord-webhook-input"
            type={showWebhook ? 'text' : 'password'}
            autoComplete="off"
            value={webhookInput}
            onChange={(e) => setWebhookInput(e.target.value)}
            placeholder={
              discordConnected
                ? '已保存至後端（留空維持現有 Webhook，或貼入新網址覆蓋）'
                : '貼上 https://discord.com/api/webhooks/...'
            }
            className={`h-11 w-full rounded-xl border bg-white pl-3.5 pr-11 font-mono text-[12.5px] text-slate-900 outline-none transition-colors placeholder:font-sans placeholder:text-slate-400 dark:bg-[#0B0D13] dark:text-white dark:placeholder:text-[#64748B] ${
              webhookFormatInvalid
                ? 'border-rose-500 focus:border-rose-500'
                : 'border-slate-900/[0.12] focus:border-[#5865F2] dark:border-white/[0.12]'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowWebhook((v) => !v)}
            aria-label={showWebhook ? '隱藏 Webhook URL' : '顯示 Webhook URL'}
            className="absolute right-2.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900/[0.05] hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            {showWebhook ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {webhookFormatInvalid ? (
          <p className="text-[12px] text-rose-500 dark:text-rose-400">
            請確認貼上完整嘅 Discord 頻道 Webhook 網址（開頭為 https://discord.com/api/webhooks/數字ID/Token）。
          </p>
        ) : (
          <p className="text-[12px] text-slate-500 dark:text-[#8B92A5]">
            Discord 頻道設定 → 整合（Integrations）→ Webhooks → 複製 Webhook URL。後端僅允許官方 Discord 網域且絕不回傳明文 Token。
          </p>
        )}

        {/* Optional Admin Token field */}
        <div className="pt-0.5">
          {!showAdminInput ? (
            <button
              type="button"
              onClick={() => setShowAdminInput(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-[#8B92A5] dark:hover:text-white"
            >
              <KeyRound className="h-3.5 w-3.5" />
              進階：填寫後端管理密碼（若 Fly.io 有設 ADMIN_TOKEN）
            </button>
          ) : (
            <div className="flex flex-col gap-1.5 rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.02] p-3 dark:border-white/[0.08] dark:bg-white/[0.02]">
              <label
                htmlFor="discord-admin-token"
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 dark:text-[#CBD5E1]"
              >
                <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                後端管理密碼（X-Admin-Token）
                {notifications?.admin_token_required && (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-600 dark:text-amber-300">
                    後端已啟用驗證
                  </span>
                )}
              </label>
              <input
                id="discord-admin-token"
                type="password"
                autoComplete="off"
                value={adminToken}
                onChange={(e) => persistAdminToken(e.target.value)}
                placeholder="輸入 Fly Secrets 中設定嘅 ADMIN_TOKEN（僅保存於本機瀏覽器）"
                className="h-9 rounded-lg border border-slate-900/[0.1] bg-white px-3 text-[12.5px] text-slate-900 outline-none focus:border-[#3B82F6] dark:border-white/[0.1] dark:bg-[#0B0D13] dark:text-white"
              />
            </div>
          )}
        </div>
      </div>

      {/* Step 3: Event Toggles */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        <div className="bento-subcard flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="text-[13px] font-semibold text-slate-900 dark:text-white">
              ⚡ 開倉成交即推
            </div>
            <div className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
              方案 C 模擬成交＋三段延遲
            </div>
          </div>
          <ToggleSwitch
            checked={notifyFill}
            onChange={setNotifyFill}
            ariaLabel="開倉成交即推"
            size="sm"
          />
        </div>

        <div className="bento-subcard flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="text-[13px] font-semibold text-slate-900 dark:text-white">
              ✅ 結算盈虧即推
            </div>
            <div className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
              輸贏、累計淨利與 N/100 進度
            </div>
          </div>
          <ToggleSwitch
            checked={notifySettle}
            onChange={setNotifySettle}
            ariaLabel="結算盈虧即推"
            size="sm"
          />
        </div>

        <div className="bento-subcard flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="text-[13px] font-semibold text-slate-900 dark:text-white">
              🚨 高優先風控警報
            </div>
            <div className="text-[11.5px] text-slate-500 dark:text-[#8B92A5]">
              Watchdog 熔斷 / SOFT_BAN / 斷線
            </div>
          </div>
          <ToggleSwitch
            checked={notifyAlert}
            onChange={setNotifyAlert}
            ariaLabel="高優先風控警報"
            size="sm"
          />
        </div>
      </div>

      {/* Step 4: Periodic Summary Cadence */}
      <div className="flex flex-col gap-2">
        <span className="text-[12.5px] font-semibold text-slate-700 dark:text-[#E5E7EB]">
          📊 定時戰報推送頻率（香港時間 HKT）
        </span>
        <div className="flex flex-wrap gap-2">
          {SUMMARY_OPTIONS.map((opt) => {
            const active = summaryMins === opt.mins;
            return (
              <button
                key={opt.mins}
                type="button"
                onClick={() => setSummaryMins(opt.mins)}
                className={`h-8 cursor-pointer rounded-lg px-3 text-[12px] font-medium transition-all ${
                  active
                    ? 'bg-[#5865F2] text-white shadow-[0_2px_10px_rgba(88,101,242,0.35)]'
                    : 'border border-slate-900/[0.08] bg-slate-900/[0.03] text-slate-600 hover:bg-slate-900/[0.07] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#CBD5E1] dark:hover:bg-white/[0.08]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[12.5px] font-medium ${
            feedback.kind === 'success'
              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-300'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            id="discord-save-btn"
            type="button"
            onClick={handleSaveConfig}
            disabled={saving || testing || disconnecting || !cleanedBase || webhookFormatInvalid}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#5865F2] px-4 text-[13px] font-semibold text-white shadow-[0_4px_14px_rgba(88,101,242,0.35)] transition-all hover:bg-[#4752C4] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            儲存並套用到後端
          </button>

          <button
            id="discord-test-btn"
            type="button"
            onClick={handleSendTest}
            disabled={
              testing ||
              saving ||
              disconnecting ||
              !cleanedBase ||
              webhookFormatInvalid ||
              (!trimmedWebhook && !discordConnected)
            }
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-900/[0.12] bg-white px-4 text-[13px] font-semibold text-slate-800 transition-colors hover:bg-slate-900/[0.04] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:hover:bg-white/[0.1]"
          >
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            發送測試卡片
          </button>
        </div>

        {discordConnected && (
          <button
            id="discord-disconnect-btn"
            type="button"
            onClick={handleDisconnectDiscord}
            disabled={disconnecting || saving || testing}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-3.5 text-[12.5px] font-medium text-rose-600 transition-colors hover:bg-rose-500/[0.14] disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-300"
          >
            {disconnecting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Unlink className="h-3.5 w-3.5" />
            )}
            中斷 Discord
          </button>
        )}
      </div>
    </section>
  );
}
