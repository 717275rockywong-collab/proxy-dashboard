function getOriginKey(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

export function isAllowedBackendUrl(raw: string): boolean {
  const cleaned = raw.trim();
  if (!cleaned) return true;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:') return true;
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

export function getSavedAdminTokenForBase(apiBase: string): string {
  const origin = getOriginKey(apiBase);
  if (!origin) return '';
  try {
    return window.sessionStorage.getItem(`shadow_admin_token:${origin}`) || '';
  } catch {
    return '';
  }
}

export function saveAdminTokenForBase(apiBase: string, val: string): void {
  const origin = getOriginKey(apiBase);
  try {
    window.localStorage.removeItem('shadow_admin_token');
    if (!origin) return;
    if (val.trim()) {
      window.sessionStorage.setItem(`shadow_admin_token:${origin}`, val.trim());
    } else {
      window.sessionStorage.removeItem(`shadow_admin_token:${origin}`);
    }
  } catch {
    // Ignore storage access errors
  }
}

export { getOriginKey };
