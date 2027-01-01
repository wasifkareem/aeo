import Header from '../components/Header.js';
import NewAuditForm from '../components/NewAuditForm.js';
import SiteLogo from '../components/SiteLogo.js';
import { missingSettings, config } from '../lib/config.js';

export const dynamic = 'force-dynamic';

const STATUS_META = {
  draft: ['neutral', 'Draft', false],
  capturing: ['info', 'Collecting', true],
  analysing: ['info', 'Analysing', true],
  ready: ['good', 'Ready', false],
  failed: ['bad', 'Failed', false],
};

const ENGINE_SHORT = { chatgpt: 'ChatGPT', gemini: 'Gemini', aio: 'AIO', perplexity: 'Perplexity' };

export default async function Home() {
  const missing = missingSettings();
  let audits = [];
  let spend = null;
  let dbError = null;

  if (!missing.includes('DATABASE_URL')) {
    try {
      const { db } = await import('../lib/db.js');
      const { monthSpend } = await import('../lib/jobs.js');
      audits = await db()`
        select id, domain, country, brand->>'name' as brand, status, engines, created_at,
               site->>'logo' as logo,
               (report->'overall'->>'namedRate')::numeric as named_rate,
               (report->'overall'->>'citedRate')::numeric as cited_rate,
               (report->'captures'->>'costUsd')::numeric as actual_cost
        from snap.audits
        order by created_at desc
        limit 100`;
      spend = await monthSpend();
    } catch (e) {
      dbError = String(e?.message || e);
    }
  }

  const readyCount = audits.filter((a) => a.status === 'ready').length;
  const activeCount = audits.filter((a) => a.status === 'capturing' || a.status === 'analysing').length;
  const capPct = spend !== null && config.monthlyCapUsd > 0 ? Math.min(100, (spend / config.monthlyCapUsd) * 100) : 0;

  return (
    <>
      <Header />
      <main className="stack-lg">
        <div className="spread" style={{ alignItems: 'flex-end' }}>
          <div>
            <h1>AI Visibility Overview</h1>
            <p className="muted" style={{ marginTop: 4 }}>
              Benchmark how often brands are named and cited across ChatGPT, Gemini, and Google AI Overviews.
            </p>
          </div>
          {spend !== null ? (
            <span className="pill neutral">
              <span className="dot" style={{ background: activeCount ? 'var(--brand)' : 'var(--good)' }} />
              {activeCount ? `${activeCount} running` : 'Idle · Ready'}
            </span>
          ) : null}
        </div>

        {missing.length ? (
          <div className="alert bad">
            <strong>Missing server configuration:</strong> {missing.join(', ')}. See README.md for setup.
          </div>
        ) : null}
        {dbError ? <div className="alert bad"><strong>Database error:</strong> {dbError}</div> : null}

        <div className="kpi-strip">
          <div className="tile">
            <div className="k">Total audits</div>
            <div className="v">{audits.length}</div>
            <div className="r">{audits.filter((a) => a.status === 'draft').length} in draft · {activeCount} active</div>
          </div>
          <div className="tile">
            <div className="k">Reports ready</div>
            <div className="v">{readyCount}</div>
            <div className="r">Shareable client snapshots</div>
          </div>
          <div className="tile">
            <div className="tile-top">
              <div className="k">Monthly capture spend</div>
              <span className="xs mono subtle">{capPct.toFixed(0)}% of cap</span>
            </div>
            <div className="v sm">${spend !== null ? spend.toFixed(2) : '–'}</div>
            <div className="bar" style={{ marginTop: 4 }}>
              <span style={{ width: `${capPct}%`, background: capPct > 85 ? 'var(--bad)' : 'var(--brand)' }} />
            </div>
            <div className="r">Cap: ${config.monthlyCapUsd.toFixed(2)} / month (uses treg :free first)</div>
          </div>
        </div>

        <NewAuditForm />

        <section className="section">
          <div className="section-head">
            <div>
              <h2>Recent audits</h2>
              <p className="xs subtle" style={{ marginTop: 2 }}>Click any brand to edit its draft, inspect progress, or view the report.</p>
            </div>
          </div>

          {audits.length ? (
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Brand</th>
                    <th>Status</th>
                    <th>Market</th>
                    <th>Engines</th>
                    <th className="num">Named</th>
                    <th className="num">Cited</th>
                    <th className="num">Cost</th>
                    <th className="num">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {audits.map((a) => {
                    const [tone, label, pulse] = STATUS_META[a.status] || ['neutral', a.status, false];
                    const engs = Array.isArray(a.engines) ? a.engines : [];
                    return (
                      <tr key={a.id}>
                        <td>
                          <a href={`/audits/${a.id}`} className="row" style={{ gap: 11, textDecoration: 'none', color: 'inherit' }}>
                            <SiteLogo name={a.brand || a.domain} domain={a.domain} logo={a.logo} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{a.brand || a.domain}</div>
                              <div className="xs mono subtle">{a.domain}</div>
                            </div>
                          </a>
                        </td>
                        <td>
                          <span className={`pill ${tone}`}>
                            <span className={`dot${pulse ? ' pulse' : ''}`} />
                            {label}
                          </span>
                        </td>
                        <td><span className="xs mono muted">{a.country || '–'}</span></td>
                        <td>
                          <div className="row-tight">
                            {engs.map((e) => <span key={e} className="engine-chip">{ENGINE_SHORT[e] || e}</span>)}
                          </div>
                        </td>
                        <td className="num">{a.named_rate !== null ? `${Math.round(Number(a.named_rate))}%` : '–'}</td>
                        <td className="num">{a.cited_rate !== null ? `${Math.round(Number(a.cited_rate))}%` : '–'}</td>
                        <td className="num">{a.actual_cost !== null ? `$${Number(a.actual_cost).toFixed(2)}` : '–'}</td>
                        <td className="num subtle">
                          {new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="card" style={{ textAlign: 'center', padding: '44px 20px' }}>
              <p style={{ fontWeight: 600 }}>No audits yet</p>
              <p className="small subtle" style={{ marginTop: 4 }}>Enter a company domain above to generate your first AI visibility snapshot.</p>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
