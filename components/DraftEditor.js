'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import SiteLogo from './SiteLogo.js';

const ENGINES = [
  ['chatgpt', 'ChatGPT'],
  ['gemini', 'Gemini'],
  ['aio', 'Google AI Overviews'],
];
const ENGINE_IDS = ENGINES.map((e) => e[0]);
const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export default function DraftEditor({ audit, cost, cap }) {
  const router = useRouter();
  const groupOf = useMemo(
    () => Object.fromEntries((audit.questions || []).map((q) => [q.text, q.group])),
    [audit.questions],
  );
  const [name, setName] = useState(audit.brand?.name || '');
  const [aliases, setAliases] = useState((audit.brand?.aliases || []).join(', '));
  const [comps, setComps] = useState((audit.competitors || []).map((c) => `${c.name} | ${c.domain || ''}`).join('\n'));
  const [questions, setQuestions] = useState((audit.questions || []).map((q) => q.text).join('\n'));
  const [keywords, setKeywords] = useState((audit.keywords || []).join('\n'));
  const [engines, setEngines] = useState(() => {
    const filtered = (audit.engines || ENGINE_IDS).filter((e) => ENGINE_IDS.includes(e));
    return filtered.length ? filtered : ENGINE_IDS;
  });
  const [samples, setSamples] = useState(audit.samples || 1);
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const q = lines(questions);
  const k = lines(keywords);
  const est = engines.reduce((s, e) => s + (e === 'aio' ? k.length * samples : q.length * samples) * (cost[e] || 0), 0);
  const totalJobs = engines.reduce((s, e) => s + (e === 'aio' ? k.length * samples : q.length * samples), 0);

  const payload = () => ({
    brand: { ...audit.brand, name, aliases: aliases.split(',').map((x) => x.trim()).filter(Boolean) },
    competitors: lines(comps).map((l) => {
      const [n, d] = l.split('|').map((x) => x.trim());
      return { name: n, domain: d || '' };
    }),
    questions: q.map((text) => ({ text, group: groupOf[text] || '' })),
    keywords: k,
    engines,
    samples,
  });

  async function save() {
    const res = await fetch(`/api/audits/${audit.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload()),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Could not save');
  }

  async function act(kind) {
    setBusy(kind);
    setError('');
    setSaved(false);
    try {
      await save();
      if (kind === 'run') {
        const res = await fetch(`/api/audits/${audit.id}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'run' }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || 'Could not start');
      } else {
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      }
      router.refresh();
    } catch (e) {
      setError(e.message);
    }
    setBusy('');
  }

  const s = audit.site || {};
  return (
    <div className="stack-lg">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <SiteLogo name={name || audit.domain} domain={audit.domain} logo={s.logo} size="lg" />
          <div className="stack-sm">
            <div className="row" style={{ gap: 10 }}>
              <h1>{name || audit.domain}</h1>
              <span className="pill neutral">Draft</span>
            </div>
            <p className="muted" style={{ maxWidth: 680 }}>{audit.brand?.one_line}</p>
            <div className="row-tight xs subtle mono">
              <span>{audit.domain}</span>
              <span>·</span>
              <span>Market: {audit.country}</span>
              <span>·</span>
              <span>{(s.pagesRead || []).length} pages read</span>
            </div>
          </div>
        </div>
        <a href="/" className="button secondary sm">← Back</a>
      </div>

      <div className="grid2">
        <div className="card stack">
          <h3>Brand &amp; competitors</h3>
          <label>
            Brand name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Aliases &amp; domain <span className="subtle">(comma-separated)</span>
            <input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="e.g. drdroid.io, Dr. Droid" />
          </label>
          <label>
            Competitors <span className="subtle">(one per line: Name | domain)</span>
            <textarea className="mono-input" value={comps} onChange={(e) => setComps(e.target.value)} style={{ minHeight: 150 }} />
          </label>
        </div>

        <div className="card stack">
          <div>
            <h3>Capture settings</h3>
            <p className="xs subtle" style={{ marginTop: 2 }}>Choose which AI surfaces and how many samples to collect.</p>
          </div>
          <div className="stack-sm">
            {ENGINES.map(([e, l]) => {
              const on = engines.includes(e);
              return (
                <label key={e} className={`engine-toggle${on ? ' on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(x) => setEngines(x.target.checked ? [...engines, e] : engines.filter((y) => y !== e))}
                  />
                  <span style={{ flex: 1 }}>{l}</span>
                  <span className="xs mono subtle">${(cost[e] || 0).toFixed(4)}/call</span>
                </label>
              );
            })}
          </div>
          <label>
            Samples per question / keyword
            <select value={samples} onChange={(e) => setSamples(Number(e.target.value))}>
              <option value={1}>1 sample (fastest, best for :free quota)</option>
              <option value={2}>2 samples (balanced)</option>
              <option value={3}>3 samples (tightest range)</option>
            </select>
          </label>

          <div style={{ paddingTop: 6, borderTop: '1px solid var(--line)' }}>
            <div className="xs subtle" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
              Site scan snapshot
            </div>
            <div className="row-tight">
              <span className={`pill ${s.aiBotsBlocked?.length ? 'bad' : 'good'}`}>
                {s.aiBotsBlocked?.length ? `✗ ${s.aiBotsBlocked.length} bots blocked` : '✓ AI crawlers allowed'}
              </span>
              <span className={`pill ${s.llmsTxt ? 'good' : 'bad'}`}>{s.llmsTxt ? '✓ llms.txt' : '✗ No llms.txt'}</span>
              <span className={`pill ${s.sitemap ? 'good' : 'bad'}`}>{s.sitemap ? `✓ Sitemap (${s.sitemapUrls})` : '✗ No sitemap'}</span>
              <span className={`pill ${s.hasFaqSchema ? 'good' : 'neutral'}`}>{s.hasFaqSchema ? '✓ FAQ schema' : 'No FAQ schema'}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid2">
        <div className="card stack-sm">
          <div className="spread">
            <h3>Buyer questions</h3>
            <span className="pill neutral mono">{q.length} questions</span>
          </div>
          <p className="xs subtle">One question per line. Unbranded buyer prompts give the cleanest benchmark.</p>
          <textarea value={questions} onChange={(e) => setQuestions(e.target.value)} style={{ minHeight: 400 }} />
        </div>
        <div className="card stack-sm">
          <div className="spread">
            <h3>Google searches (AI Overviews)</h3>
            <span className="pill neutral mono">{k.length} searches</span>
          </div>
          <p className="xs subtle">One short search query per line for Google SERP + AI Overview checks.</p>
          <textarea className="mono-input" value={keywords} onChange={(e) => setKeywords(e.target.value)} style={{ minHeight: 400 }} />
        </div>
      </div>

      {error ? <div className="alert bad">{error}</div> : null}

      <div className="sticky-bar spread">
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>
            {totalJobs} captures · Est. <span className="mono">${est.toFixed(2)}</span>{' '}
            <span className="xs subtle" style={{ fontWeight: 400 }}>(cap ${cap}/mo · uses treg :free first)</span>
          </div>
          <div className="xs subtle">Daily free tier covers up to 30 ChatGPT, 30 Gemini, and 30 Google AIO calls/day.</div>
        </div>
        <div className="row">
          {saved ? <span className="xs" style={{ color: 'var(--good)', fontWeight: 600 }}>✓ Draft saved</span> : null}
          <button className="secondary" disabled={!!busy} onClick={() => act('save')}>
            {busy === 'save' ? 'Saving…' : 'Save draft'}
          </button>
          <button className="primary" disabled={!!busy || !q.length || !engines.length} onClick={() => act('run')}>
            {busy === 'run' ? <><span className="spinner" />Starting…</> : 'Run audit →'}
          </button>
        </div>
      </div>
    </div>
  );
}
