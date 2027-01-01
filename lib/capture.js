// Answer capture through treg (prefers :free daily allowance first, falls back to paid when exhausted).
// Each function returns { kind: 'ok'|'submitted'|'running'|'retry'|'balance'|'auth'|'error', ... }.
import { cleanUrl } from './util.js';

const BASE = process.env.TREG_BASE_URL || 'https://treg.to/call/'; // override only for local tests
const BALANCE = /insufficient|balance|top.?up|payment required/i;
const BUSY = /money_admission_timeout|too many requests|rate.?limit/i;
const FREE_EXHAUSTED = /daily.?free|free.?(limit|quota|exhaust|used|allowance|cap)|no free|not eligible.*free|more than \$0\.01/i;
const USE_FREE = process.env.TREG_USE_FREE !== 'false';

async function call(endpoint, { body, query, timeoutMs = 60000 } = {}) {
  const url = new URL(BASE + endpoint);
  Object.entries(query || {}).forEach(([k, v]) => url.searchParams.set(k, v));
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'X-Treg-Token': process.env.TREG_TOKEN || '', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  } catch (e) {
    return { status: 0, json: null, text: String(e?.message || e) };
  } finally {
    clearTimeout(t);
  }
}

// Try `<endpoint>:free` first to consume treg's daily free allowance before spending balance.
async function callWithFree(endpoint, opts) {
  if (USE_FREE) {
    const freeRes = await call(`${endpoint}:free`, opts);
    if (freeRes.status >= 200 && freeRes.status < 300 && freeRes.json?.success !== false) {
      return { ...freeRes, usedFree: true };
    }
    const freeDone = [402, 403, 404, 429].includes(freeRes.status) && FREE_EXHAUSTED.test(freeRes.text || '');
    if (!freeDone) return { ...freeRes, usedFree: false };
  }
  const paidRes = await call(endpoint, opts);
  return { ...paidRes, usedFree: false };
}

function failure(r) {
  const msg = `HTTP ${r.status}: ${(r.text || '').slice(0, 400)}`;
  if (r.status === 401 || r.status === 403) return { kind: 'auth', error: msg };
  if (r.status === 402 || BALANCE.test(r.text || '')) return { kind: 'balance', error: msg };
  if (r.status === 429 || r.status === 0 || BUSY.test(r.text || '')) return { kind: 'retry', error: msg };
  return { kind: 'error', error: msg };
}

function sourcesFrom(obj) {
  const out = [];
  for (const key of ['sources', 'citationPills']) {
    for (const s of Array.isArray(obj?.[key]) ? obj[key] : []) {
      const url = cleanUrl(s?.url || '');
      if (url && /^https?:/.test(url)) out.push({ url, title: s.label || s.title || '' });
    }
  }
  return dedupe(out);
}

const dedupe = (list) => {
  const seen = new Set();
  return list.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
};

const stripLinks = (md) => (md || '').replace(/\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, '$1');

// Synchronous ChatGPT scrape (supports treg :free daily allowance: 30/day).
export async function chatgpt(prompt, country) {
  const r = await callWithFree('cloro.ai-search.chatgpt.scrape', {
    body: { prompt, country, include: { markdown: true } },
    timeoutMs: 120000,
  });
  const res = r.json?.result || r.json;
  const text = res?.text || stripLinks(res?.markdown);
  if (r.status >= 200 && r.status < 300 && r.json?.success !== false && text) {
    return { kind: 'ok', answer: text, sources: sourcesFrom(res), ...(r.usedFree ? { cost: 0 } : {}) };
  }
  return failure(r);
}

// Legacy async ChatGPT task helpers (kept for any previously submitted tasks).
export async function chatgptSubmit(prompt, country) {
  const r = await call('cloro.ai-search.chatgpt.scrape.task', { body: { taskType: 'CHATGPT', payload: { prompt, country, include: { markdown: true } } } });
  const id = r.json?.task?.id;
  if (r.status >= 200 && r.status < 300 && id) return { kind: 'submitted', taskId: id };
  return failure(r);
}

export async function chatgptPoll(taskId) {
  const r = await call('cloro.ai-search.task.status', { query: { taskId }, timeoutMs: 30000 });
  const st = r.json?.task?.status;
  if (st === 'COMPLETED') {
    const ans = r.json.response || r.json.result || r.json;
    const text = ans.text || stripLinks(ans.markdown);
    if (!text) return { kind: 'error', error: 'empty answer' };
    return { kind: 'ok', answer: text, sources: sourcesFrom(ans) };
  }
  if (st === 'FAILED') return { kind: 'error', error: 'task FAILED' };
  if (r.status === 404 || /not_owned|not_found|not found/i.test(r.text || '')) return { kind: 'error', error: `HTTP ${r.status}` };
  return { kind: 'running' };
}

export async function gemini(prompt, country) {
  const r = await callWithFree('cloro.ai-search.gemini.scrape', {
    body: { prompt, country, include: { markdown: true } },
    timeoutMs: 180000,
  });
  const res = r.json?.result || r.json;
  const text = stripLinks(res?.markdown) || res?.text;
  if (r.status >= 200 && r.status < 300 && r.json?.success !== false && text) {
    return { kind: 'ok', answer: text, sources: sourcesFrom(res), ...(r.usedFree ? { cost: 0 } : {}) };
  }
  return failure(r);
}

export async function perplexity(prompt, country) {
  const r = await call('dataforseo.x.ai-optimization-perplexity-llm-responses-live', {
    body: [{ model_name: 'sonar', web_search_country_iso_code: country, user_prompt: prompt }], timeoutMs: 90000,
  });
  const task = r.json?.tasks?.[0];
  const res = task?.result?.[0];
  const items = Array.isArray(res?.items) ? res.items : [];
  if (r.status >= 200 && r.status < 300 && task?.status_code === 20000 && items.length) {
    const texts = [];
    const sources = [];
    for (const it of items) for (const sec of it.sections || []) {
      if (sec.text) texts.push(sec.text);
      for (const a of sec.annotations || []) { const url = cleanUrl(a.url || ''); if (url) sources.push({ url, title: a.title || '' }); }
    }
    if (texts.length) return { kind: 'ok', answer: texts.join('\n\n'), sources: dedupe(sources), cost: typeof task.cost === 'number' ? task.cost : undefined };
  }
  if (r.status >= 200 && r.status < 300 && task) return { kind: 'error', error: `provider status ${task.status_code} ${task.status_message || ''}` };
  return failure(r);
}

function organicFrom(res) {
  // The organic list's key has varied; take the first array of results that carry a link.
  for (const key of ['organic', 'organicResults', 'organic_results', 'results']) {
    const arr = res?.[key];
    if (Array.isArray(arr) && arr.some((x) => x?.link || x?.url)) {
      return arr.slice(0, 20).map((x, i) => ({ position: Number(x.position) || i + 1, url: cleanUrl(x.link || x.url || '') || '', title: x.title || '' })).filter((x) => x.url);
    }
  }
  return [];
}

export async function googleAio(query, country) {
  const r = await callWithFree('cloro.google.serp.organic', {
    body: { query, gl: country, hl: 'en', device: 'desktop', pages: 1, include: { aioverview: true } },
    timeoutMs: 120000,
  });
  const res = r.json?.result || r.json;
  if (r.status >= 200 && r.status < 300 && r.json?.success !== false && res) {
    const aio = res.aioverview || null;
    // An empty AI Overview is a valid result: Google showed none for this search.
    return { kind: 'ok', answer: aio?.text || '', sources: aio ? sourcesFrom(aio) : [], organic: organicFrom(res), ...(r.usedFree ? { cost: 0 } : {}) };
  }
  return failure(r);
}
