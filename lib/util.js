export function hostOf(url) {
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function normaliseUrl(url) {
  const u = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
  u.hash = '';
  return u.toString();
}

// A domain belongs to a site when it is the site's domain or one of its subdomains.
export function domainMatches(domain, site) {
  if (!domain || !site) return false;
  return domain === site || domain.endsWith(`.${site}`);
}

export function cleanUrl(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    [...u.searchParams.keys()].forEach((k) => { if (/^utm_/i.test(k)) u.searchParams.delete(k); });
    return u.toString().replace(/\?$/, '');
  } catch {
    return null;
  }
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Does the text name the brand? Whole-word, case-insensitive; names of 3 letters or fewer must match case.
export function names(text, terms) {
  if (!text) return false;
  return terms.filter(Boolean).some((t) => {
    const term = t.trim();
    if (!term) return false;
    const flags = term.length <= 3 ? 'u' : 'iu';
    return new RegExp(`(^|[^\\p{L}\\p{N}])${esc(term)}($|[^\\p{L}\\p{N}])`, flags).test(text);
  });
}

// Wilson score interval for a rate, as the "likely range" shown next to each rate.
export function wilson(k, n, z = 1.96) {
  if (!n) return { rate: null, low: null, high: null };
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { rate: p, low: Math.max(0, (c - m) / d), high: Math.min(1, (c + m) / d) };
}

export async function fetchText(url, { timeoutMs = 15000, maxBytes = 1_500_000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; AEO-Snapshot/0.1)', accept: 'text/html,application/xhtml+xml,text/plain,*/*' },
    });
    const buf = await res.arrayBuffer();
    const text = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, maxBytes));
    return { ok: res.ok, status: res.status, url: res.url, text, type: res.headers.get('content-type') || '' };
  } catch (e) {
    return { ok: false, status: 0, url, text: '', error: String(e?.message || e) };
  } finally {
    clearTimeout(t);
  }
}
