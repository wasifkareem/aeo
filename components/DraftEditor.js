'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

const ENGINES = [['chatgpt', 'ChatGPT'], ['gemini', 'Gemini'], ['aio', 'Google AI Overviews']];
const ENGINE_IDS = ENGINES.map((e) => e[0]);
const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export default function DraftEditor({ audit, cost, cap }) {
  const router = useRouter();
  const groupOf = useMemo(() => Object.fromEntries((audit.questions || []).map((q) => [q.text, q.group])), [audit.questions]);
  const [name, setName] = useState(audit.brand?.name || '');
  const [aliases, setAliases] = useState((audit.brand?.aliases || []).join(', '));
  const [comps, setComps] = useState((audit.competitors || []).map((c) => `${c.name} | ${c.domain || ''}`).join('\n'));
  const [questions, setQuestions] = useState((audit.questions || []).map((q) => q.text).join('\n'));
  const [keywords, setKeywords] = useState((audit.keywords || []).join('\n'));
  const [engines, setEngines] = useState(() => {
    const filtered = (audit.engines || ENGINE_IDS).filter((e) => ENGINE_IDS.includes(e));
    return filtered.length ? filtered : ENGINE_IDS;
  });
  const [samples, setSamples] = useState(audit.samples || 2);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const q = lines(questions);
  const k = lines(keywords);
  const est = engines.reduce((s, e) => s + (e === 'aio' ? k.length * samples : q.length * (e === 'perplexity' ? 1 : samples)) * (cost[e] || 0), 0);

  const payload = () => ({
    brand: { ...audit.brand, name, aliases: aliases.split(',').map((x) => x.trim()).filter(Boolean) },
    competitors: lines(comps).map((l) => { const [n, d] = l.split('|').map((x) => x.trim()); return { name: n, domain: d || '' }; }),
    questions: q.map((text) => ({ text, group: groupOf[text] || '' })),
    keywords: k, engines, samples,
  });

  async function save() {
    const res = await fetch(`/api/audits/${audit.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload()) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Could not save');
  }
  async function act(kind) {
    setBusy(kind); setError('');
    try {
      await save();
      if (kind === 'run') {
        const res = await fetch(`/api/audits/${audit.id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'run' }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || 'Could not start');
      }
      router.refresh();
    } catch (e) { setError(e.message); }
    setBusy('');
  }

  const s = audit.site || {};
  return (
    <div className="stack">
      <h1>{name || audit.domain}</h1>
      <p className="muted">{audit.brand?.one_line} <span className="small">({audit.domain}, buyers in {audit.country})</span></p>
      <p className="small muted">Check the brand name, competitors and questions, edit anything that is off, then run. The questions decide the results.</p>

      <div className="grid2">
        <div className="card stack">
          <label>Brand name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Other spellings (comma-separated)<input value={aliases} onChange={(e) => setAliases(e.target.value)} /></label>
          <label>Competitors, one per line: Name | domain<textarea value={comps} onChange={(e) => setComps(e.target.value)} style={{ minHeight: 140 }} /></label>
        </div>
        <div className="card stack">
          <h3>What the app found on the site</h3>
          <ul className="small checks">
            <li>AI crawlers blocked in robots.txt: {s.aiBotsBlocked?.length ? s.aiBotsBlocked.join(', ') : 'none'}</li>
            <li>llms.txt: {s.llmsTxt ? 'found' : 'not found'} · Sitemap: {s.sitemap ? `found (${s.sitemapUrls} addresses)` : 'not found'}</li>
            <li>Markup: {s.schemaTypes?.length ? s.schemaTypes.slice(0, 8).join(', ') : 'none on the home page'}</li>
            <li>Pages read: {(s.pagesRead || []).length}</li>
          </ul>
          <div className="row">{ENGINES.map(([e, l]) => (
            <label key={e} className="row" style={{ gap: 6 }}><input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={engines.includes(e)}
              onChange={(x) => setEngines(x.target.checked ? [...engines, e] : engines.filter((y) => y !== e))} />{l}</label>
          ))}</div>
          <label>Answers per question<select value={samples} onChange={(e) => setSamples(Number(e.target.value))}>
            <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>
        </div>
      </div>

      <div className="grid2">
        <label className="card">Questions for the assistants ({q.length}), one per line<textarea value={questions} onChange={(e) => setQuestions(e.target.value)} style={{ minHeight: 420 }} /></label>
        <label className="card">Google searches ({k.length}), one per line<textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} style={{ minHeight: 420 }} /></label>
      </div>

      <div className="card spread">
        <span>Estimated cost: <b>${est.toFixed(2)}</b> <span className="small muted">(monthly cap ${cap})</span></span>
        <div className="row">
          <button className="secondary" disabled={!!busy} onClick={() => act('save')}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
          <button disabled={!!busy || !q.length || !engines.length} onClick={() => act('run')}>{busy === 'run' ? 'Starting…' : 'Run the audit'}</button>
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
