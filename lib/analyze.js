import { ENGINES, ENGINE_LABEL } from './config.js';
import { hostOf, domainMatches, names, wilson, fetchText } from './util.js';
import { htmlToText } from './site.js';
import { writeActions } from './llm.js';

const REVIEW = ['g2.com', 'capterra.com', 'capterra.in', 'getapp.com', 'softwareadvice.com', 'trustradius.com', 'trustpilot.com', 'softwaresuggest.com',
  'technologycounter.com', 'sourceforge.net', 'slashdot.org', 'gartner.com', 'producthunt.com', 'saasworthy.com', 'goodfirms.co', 'clutch.co', 'techjockey.com'];
const VIDEO = ['youtube.com', 'youtu.be', 'vimeo.com'];
const FORUM = ['reddit.com', 'quora.com', 'stackexchange.com', 'stackoverflow.com'];
const SOCIAL = ['linkedin.com', 'x.com', 'twitter.com', 'facebook.com', 'instagram.com', 'medium.com'];
const REFERENCE = ['wikipedia.org'];

const isIn = (d, list) => list.some((x) => domainMatches(d, x));

function siteType(domain, audit) {
  if (domainMatches(domain, audit.domain)) return 'yours';
  if ((audit.competitors || []).some((c) => domainMatches(domain, hostOf(c.domain || '')))) return 'competitor';
  if (isIn(domain, REVIEW)) return 'review site';
  if (isIn(domain, VIDEO)) return 'video';
  if (isIn(domain, FORUM)) return 'forum';
  if (isIn(domain, SOCIAL)) return 'social';
  if (isIn(domain, REFERENCE)) return 'reference';
  return 'article or list';
}

const pct = (x) => (x == null ? null : Math.round(x * 1000) / 10);

export async function analyse(audit, jobs) {
  const brandTerms = [audit.brand?.name, ...(audit.brand?.aliases || [])].filter(Boolean);
  const comps = (audit.competitors || []).filter((c) => c?.name).map((c) => ({ name: c.name, domain: hostOf(c.domain || '') }));
  const ok = jobs.filter((j) => j.status === 'ok');
  const engines = (audit.engines || ENGINES).filter((e) => ENGINES.includes(e));

  // One record per captured answer.
  const rows = ok.map((j) => {
    const text = j.answer || '';
    const sources = Array.isArray(j.sources) ? j.sources : [];
    const doms = sources.map((s) => ({ ...s, domain: hostOf(s.url) })).filter((s) => s.domain);
    const brandRank = (Array.isArray(j.organic) ? j.organic : []).find((o) => domainMatches(hostOf(o.url), audit.domain))?.position || null;
    return {
      engine: j.engine, item: j.item_index, query: j.query,
      hasAnswer: text.trim().length > 0,
      named: names(text, brandTerms),
      cited: doms.some((s) => domainMatches(s.domain, audit.domain)),
      comps: comps.filter((c) => names(text, [c.name]) || doms.some((s) => c.domain && domainMatches(s.domain, c.domain))).map((c) => c.name),
      sources: doms, brandRank,
    };
  });
  const answered = rows.filter((r) => r.hasAnswer);

  // Scorecard per assistant.
  const engineStats = engines.map((e) => {
    const all = rows.filter((r) => r.engine === e);
    const a = all.filter((r) => r.hasAnswer);
    const k = a.filter((r) => r.named).length;
    const c = a.filter((r) => r.cited).length;
    const nw = wilson(k, a.length);
    const cw = wilson(c, a.length);
    return {
      engine: e, label: ENGINE_LABEL[e], captures: all.length, answers: a.length,
      named: k, cited: c,
      namedRate: pct(nw.rate), namedLow: pct(nw.low), namedHigh: pct(nw.high),
      citedRate: pct(cw.rate), citedLow: pct(cw.low), citedHigh: pct(cw.high),
      aioShownRate: e === 'aio' && all.length ? pct(a.length / all.length) : null,
      failed: jobs.filter((j) => j.engine === e && j.status === 'failed').length,
    };
  });

  // Share of voice: answers that name each brand, across every assistant.
  const sovCounts = [{ name: audit.brand?.name || audit.domain, isBrand: true, answers: answered.filter((r) => r.named).length },
    ...comps.map((c) => ({ name: c.name, isBrand: false, answers: answered.filter((r) => r.comps.includes(c.name)).length }))];
  const sovTotal = sovCounts.reduce((s, x) => s + x.answers, 0);
  const sov = sovCounts.map((x) => ({ ...x, share: sovTotal ? pct(x.answers / sovTotal) : 0 })).sort((a, b) => b.answers - a.answers);

  // Questions: who wins each one.
  const assistantEngines = engines.filter((e) => e !== 'aio');
  const questions = (audit.questions || []).map((q, i) => {
    const qa = answered.filter((r) => r.engine !== 'aio' && r.item === i);
    const per = Object.fromEntries(assistantEngines.map((e) => {
      const x = qa.filter((r) => r.engine === e);
      return [e, { n: x.length, named: x.filter((r) => r.named).length }];
    }));
    const compCount = {};
    qa.forEach((r) => r.comps.forEach((c) => { compCount[c] = (compCount[c] || 0) + 1; }));
    const domCount = {};
    qa.forEach((r) => new Set(r.sources.map((s) => s.domain)).forEach((d) => { domCount[d] = (domCount[d] || 0) + 1; }));
    const named = qa.filter((r) => r.named).length;
    const status = !qa.length ? 'no data' : named * 2 >= qa.length ? 'strong' : named > 0 ? 'sometimes'
      : Object.keys(compCount).length ? 'competitors win' : 'nobody named';
    return {
      i, text: q.text, group: q.group || '', answers: qa.length, named, cited: qa.filter((r) => r.cited).length, per, status,
      competitors: Object.entries(compCount).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
      topSources: Object.entries(domCount).filter(([d]) => !domainMatches(d, audit.domain)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([domain, n]) => ({ domain, n })),
    };
  });

  // Google searches.
  const keywords = engines.includes('aio') ? (audit.keywords || []).map((kw, i) => {
    const x = rows.filter((r) => r.engine === 'aio' && r.item === i);
    const shown = x.filter((r) => r.hasAnswer);
    const ranks = x.map((r) => r.brandRank).filter(Boolean);
    const domCount = {};
    shown.forEach((r) => new Set(r.sources.map((s) => s.domain)).forEach((d) => { domCount[d] = (domCount[d] || 0) + 1; }));
    return {
      i, text: typeof kw === 'string' ? kw : kw.text, captures: x.length, aioShown: shown.length,
      cited: shown.filter((r) => r.cited).length, named: shown.filter((r) => r.named).length,
      bestRank: ranks.length ? Math.min(...ranks) : null,
      topSources: Object.entries(domCount).filter(([d]) => !domainMatches(d, audit.domain)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([domain, n]) => ({ domain, n })),
    };
  }) : [];

  // Websites the answers rely on.
  const domMap = new Map();
  const urlMap = new Map();
  for (const r of answered) {
    const seenD = new Set();
    const seenU = new Set();
    for (const s of r.sources) {
      if (!seenD.has(s.domain)) {
        seenD.add(s.domain);
        const d = domMap.get(s.domain) || { domain: s.domain, answers: 0, namedYou: 0, engines: new Set() };
        d.answers += 1; if (r.named) d.namedYou += 1; d.engines.add(r.engine);
        domMap.set(s.domain, d);
      }
      if (!seenU.has(s.url)) {
        seenU.add(s.url);
        const u = urlMap.get(s.url) || { url: s.url, title: s.title, domain: s.domain, answers: 0, engines: new Set(), queries: new Set() };
        u.answers += 1; u.engines.add(r.engine); u.queries.add(r.query);
        urlMap.set(s.url, u);
      }
    }
  }
  const domains = [...domMap.values()].map((d) => ({ ...d, engines: [...d.engines].map((e) => ENGINE_LABEL[e]), type: siteType(d.domain, audit) }))
    .sort((a, b) => b.answers - a.answers).slice(0, 30);
  const ownPages = [...urlMap.values()].filter((u) => domainMatches(u.domain, audit.domain))
    .map((u) => ({ url: u.url, answers: u.answers, engines: [...u.engines].map((e) => ENGINE_LABEL[e]) })).sort((a, b) => b.answers - a.answers).slice(0, 20);

  // The most-cited outside pages: do they mention the brand? (a page that doesn't is a listing or outreach target)
  const candidates = [...urlMap.values()]
    .filter((u) => !['yours', 'competitor', 'video', 'social'].includes(siteType(u.domain, audit)))
    .sort((a, b) => b.answers - a.answers).slice(0, 15);
  const targets = await Promise.all(candidates.map(async (u) => {
    const page = await fetchText(u.url, { timeoutMs: 12000 });
    const mentions = page.ok ? names(htmlToText(page.text), brandTerms) : null;
    return { url: u.url, title: u.title, domain: u.domain, type: siteType(u.domain, audit), answers: u.answers,
      engines: [...u.engines].map((e) => ENGINE_LABEL[e]), questions: [...u.queries].slice(0, 3), mentionsYou: mentions };
  }));
  const reviewSites = domains.filter((d) => d.type === 'review site');

  const totalAnswers = answered.filter((r) => r.engine !== 'aio').length;
  const overall = {
    answers: totalAnswers,
    namedRate: pct(totalAnswers ? answered.filter((r) => r.engine !== 'aio' && r.named).length / totalAnswers : null),
    citedRate: pct(totalAnswers ? answered.filter((r) => r.engine !== 'aio' && r.cited).length / totalAnswers : null),
  };

  const facts = {
    brand: audit.brand, domain: audit.domain, country: audit.country,
    assistants: engineStats.map(({ label, answers, namedRate, citedRate, aioShownRate }) => ({ label, answers, namedRate, citedRate, aioShownRate })),
    shareOfVoice: sov.map(({ name, share, answers }) => ({ name, share, answers })),
    questionsCompetitorsWin: questions.filter((q) => q.status === 'competitors win').slice(0, 12).map((q) => ({ q: q.text, competitors: q.competitors.slice(0, 3), sources: q.topSources })),
    questionsStrong: questions.filter((q) => q.status === 'strong').map((q) => q.text).slice(0, 10),
    topSitesCited: domains.slice(0, 15).map(({ domain, type, answers, namedYou }) => ({ domain, type, answers, answersNamingYou: namedYou })),
    pagesThatLeaveYouOut: targets.filter((t) => t.mentionsYou === false).map(({ url, type, answers }) => ({ url, type, answers })),
    reviewSitesCited: reviewSites.map((d) => d.domain),
    yourPagesCited: ownPages.slice(0, 8),
    google: keywords.length ? {
      searches: keywords.length,
      aiOverviewShown: keywords.filter((k) => k.aioShown).length,
      citedInAiOverview: keywords.filter((k) => k.cited).length,
      inGoogleTop10: keywords.filter((k) => k.bestRank && k.bestRank <= 10).length,
    } : null,
    siteChecks: audit.site,
  };

  let plan;
  let planSource = 'claude';
  try {
    plan = await writeActions(facts);
  } catch (e) {
    plan = rulesPlan(facts);
    planSource = 'fixed rules, because Claude could not be reached';
    console.error('writeActions failed:', e?.message || e);
  }

  return {
    generatedAt: new Date().toISOString(), brand: audit.brand, domain: audit.domain, country: audit.country, url: audit.url,
    captures: { total: jobs.length, ok: ok.length, failed: jobs.filter((j) => j.status === 'failed').length,
      costUsd: Math.round(jobs.reduce((s, j) => s + Number(j.cost_usd || 0), 0) * 100) / 100 },
    samples: audit.samples, overall, engines: engineStats, sov, questions, keywords, domains, targets, ownPages, reviewSites,
    site: audit.site, summary: plan.summary, actions: plan.actions, planSource,
  };
}

function rulesPlan(f) {
  const a = [];
  const add = (title, why, how, area, impact, effort) => a.push({ title, why, how, area, impact, effort });
  if (f.siteChecks?.aiBotsBlocked?.length) add('Let AI crawlers read the site', `robots.txt blocks ${f.siteChecks.aiBotsBlocked.join(', ')}.`, 'Remove the Disallow rules for these crawlers in robots.txt.', 'technical', 'high', 'low');
  f.pagesThatLeaveYouOut.slice(0, 4).forEach((t) => add(`Get listed on ${new URL(t.url).hostname}`, `Cited in ${t.answers} answers and does not mention you.`, 'Contact the author or editor with a ready-to-paste entry, or submit a listing.', 'outreach', 'high', 'medium'));
  f.questionsCompetitorsWin.slice(0, 3).forEach((q) => add(`Write a page that answers "${q.q}"`, `Competitors are named here and you are not (${q.competitors.map((c) => c.name).join(', ')}).`, 'Publish a direct answer with a comparison table and FAQ, and link it from related pages.', 'content', 'high', 'medium'));
  if (!f.siteChecks?.hasFaqSchema) add('Add FAQ markup to key pages', 'No FAQPage markup was found on the pages read.', 'Add a short FAQ with FAQPage JSON-LD to the home, pricing and product pages.', 'technical', 'medium', 'low');
  if (!f.siteChecks?.llmsTxt) add('Publish an llms.txt file', 'No llms.txt was found.', 'Add /llms.txt with a plain summary of the product, pricing model and key pages.', 'brand facts', 'low', 'low');
  return { summary: 'Automatic summary unavailable; the actions below come from fixed rules applied to the findings.', actions: a.slice(0, 10) };
}
