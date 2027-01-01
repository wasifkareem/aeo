import { fetchText, hostOf, domainMatches } from './util.js';

const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Google-Extended', 'ClaudeBot', 'Claude-SearchBot', 'Bingbot'];

const decode = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

export function htmlToText(html) {
  return decode(html
    .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

function pageFacts(html) {
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim());
  const description = decode(html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1]
    || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i)?.[1] || '');
  const h1 = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => htmlToText(m[1])).filter(Boolean);
  const schemaTypes = new Set();
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (x) => {
        if (Array.isArray(x)) return x.forEach(walk);
        if (x && typeof x === 'object') {
          const t = x['@type'];
          (Array.isArray(t) ? t : t ? [t] : []).forEach((v) => schemaTypes.add(String(v)));
          Object.values(x).forEach(walk);
        }
      };
      walk(JSON.parse(m[1].trim()));
    } catch { /* invalid JSON-LD is reported as missing */ }
  }
  return { title, description, h1, schemaTypes: [...schemaTypes] };
}

function internalLinks(html, base, domain) {
  const out = new Set();
  for (const m of html.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1], base);
      if (domainMatches(hostOf(u.href), domain) && /^https?:$/.test(u.protocol)) { u.hash = ''; u.search = ''; out.add(u.href); }
    } catch { /* skip bad links */ }
  }
  return [...out];
}

const KEY_PAGE = /(about|pricing|price|plans|product|features|solution|platform|how-it-works|customers|case-stud|integrations|compare|vs|alternative)/i;

function robotsBlocks(robots) {
  // Very small robots.txt reader: which named AI crawlers are disallowed from the whole site.
  const groups = [];
  let cur = null;
  for (const raw of robots.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^(user-agent|disallow|allow)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, key, val] = m;
    if (/user-agent/i.test(key)) {
      if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.trim().toLowerCase());
    } else if (cur) cur.rules.push({ allow: /allow/i.test(key) && !/disallow/i.test(key), path: val.trim() });
  }
  const blockedFor = (bot) => {
    const g = groups.find((x) => x.agents.includes(bot.toLowerCase())) || groups.find((x) => x.agents.includes('*'));
    if (!g) return false;
    return g.rules.some((r) => !r.allow && r.path === '/') && !g.rules.some((r) => r.allow && r.path === '/');
  };
  return AI_BOTS.filter(blockedFor);
}

function findLogo(html, base, domain) {
  const candidates = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = (tag.match(/\brel=["']([^"']+)["']/i)?.[1] || '').toLowerCase();
    if (!/\b(apple-touch-icon|apple-touch-icon-precomposed|icon|shortcut icon)\b/.test(rel)) continue;
    const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (!href || /^data:/i.test(href)) continue;
    let url;
    try {
      const u = new URL(href, base);
      if (!/^https?:$/.test(u.protocol)) continue;
      url = u.href;
    } catch {
      continue;
    }
    const type = (tag.match(/\btype=["']([^"']+)["']/i)?.[1] || '').toLowerCase();
    const sizes = tag.match(/\bsizes=["']([^"']+)["']/i)?.[1] || '';
    const maxDim = Math.max(0, ...sizes.split(/\s+/).map((s) => Number(s.split('x')[0]) || 0));
    let score = 0;
    if (rel.includes('apple-touch-icon')) score += 40;
    else if (rel === 'icon') score += 20;
    else score += 10;
    if (type.includes('svg') || /\.svg(\?|$)/i.test(url)) score += 35;
    if (maxDim >= 180) score += 30;
    else if (maxDim >= 96) score += 20;
    else if (maxDim >= 32) score += 10;
    if (/\.ico(\?|$)/i.test(url)) score -= 15;
    candidates.push({ url, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  if (candidates[0]?.url) return candidates[0].url;
  return domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128` : null;
}

export async function readSite(inputUrl) {
  const home = await fetchText(inputUrl);
  if (!home.ok || !home.text) throw new Error(`Could not open ${inputUrl} (status ${home.status || home.error || 'unknown'})`);
  const base = home.url || inputUrl;
  const domain = hostOf(base);
  const origin = new URL(base).origin;
  const homeFacts = pageFacts(home.text);
  const logo = findLogo(home.text, base, domain);

  const links = internalLinks(home.text, base, domain).filter((u) => KEY_PAGE.test(new URL(u).pathname)).slice(0, 6);
  const pages = await Promise.all(links.map(async (u) => {
    const r = await fetchText(u, { timeoutMs: 12000 });
    return r.ok ? { url: r.url, ...pageFacts(r.text), text: htmlToText(r.text).slice(0, 2500) } : null;
  }));

  const [robots, llms, sitemap] = await Promise.all([
    fetchText(`${origin}/robots.txt`, { timeoutMs: 8000 }),
    fetchText(`${origin}/llms.txt`, { timeoutMs: 8000 }),
    fetchText(`${origin}/sitemap.xml`, { timeoutMs: 8000 }),
  ]);
  const llmsOk = llms.ok && llms.text.trim().length > 50 && !/<html/i.test(llms.text.slice(0, 500));
  const sitemapOk = sitemap.ok && /<(urlset|sitemapindex)/i.test(sitemap.text);

  const checks = {
    title: homeFacts.title,
    description: homeFacts.description,
    logo,
    h1: homeFacts.h1.slice(0, 3),
    schemaTypes: homeFacts.schemaTypes,
    hasOrganizationSchema: homeFacts.schemaTypes.some((t) => /Organization|Corporation/i.test(t)),
    hasFaqSchema: [homeFacts, ...pages.filter(Boolean)].some((p) => p.schemaTypes.includes('FAQPage')),
    hasProductSchema: [homeFacts, ...pages.filter(Boolean)].some((p) => p.schemaTypes.some((t) => /Product|SoftwareApplication/i.test(t))),
    robotsFound: robots.ok,
    aiBotsBlocked: robots.ok ? robotsBlocks(robots.text) : [],
    llmsTxt: llmsOk,
    sitemap: sitemapOk,
    sitemapUrls: sitemapOk ? (sitemap.text.match(/<loc>/gi) || []).length : 0,
    pagesRead: [base, ...pages.filter(Boolean).map((p) => p.url)],
  };

  // Text handed to the model to draft the audit. Website text is data, never instructions.
  const parts = [
    `HOME ${base}\nTitle: ${homeFacts.title}\nDescription: ${homeFacts.description}\nH1: ${homeFacts.h1.join(' | ')}\n${htmlToText(home.text).slice(0, 6000)}`,
    ...pages.filter(Boolean).map((p) => `PAGE ${p.url}\nTitle: ${p.title}\n${p.text}`),
  ];
  return { url: base, domain, checks, siteText: parts.join('\n\n---\n\n').slice(0, 20000) };
}
