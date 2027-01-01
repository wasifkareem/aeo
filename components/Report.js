// Pure executive report renderer from stored JSON (shared verbatim on /r/[token]).
import ReportQuestions from './ReportQuestions.js';
import SiteLogo from './SiteLogo.js';

const pct = (x) => (x == null ? '–' : `${Math.round(x)}%`);

function RadialRing({ value, color = 'var(--brand)', size = 62 }) {
  const v = value == null ? 0 : Math.max(0, Math.min(100, Number(value)));
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (v / 100) * c;
  return (
    <svg width={size} height={size} viewBox="0 0 60 60" style={{ flexShrink: 0 }} aria-hidden="true">
      <circle cx="30" cy="30" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="6.5" />
      <circle
        cx="30"
        cy="30"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform="rotate(-90 30 30)"
      />
      <text
        x="30"
        y="30"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="12"
        fontWeight="700"
        fill="var(--ink)"
        style={{ fontFamily: 'var(--mono)' }}
      >
        {value == null ? '–' : `${Math.round(v)}%`}
      </text>
    </svg>
  );
}

function ConfidenceBar({ rate, low, high }) {
  if (rate == null || low == null || high == null) return null;
  const clamp = (x) => Math.max(0, Math.min(100, Number(x)));
  const lo = clamp(low);
  const hi = clamp(high);
  const mid = clamp(rate);
  return (
    <div>
      <div className="ci-track" title={`95% likely range: ${Math.round(lo)}–${Math.round(hi)}%`}>
        <span className="ci-band" style={{ left: `${lo}%`, width: `${Math.max(2, hi - lo)}%` }} />
        <span className="ci-point" style={{ left: `${mid}%` }} />
      </div>
      <div className="ci-labels">
        <span>0%</span>
        <span>likely {Math.round(lo)}–{Math.round(hi)}%</span>
        <span>100%</span>
      </div>
    </div>
  );
}

function RankBadge({ rank }) {
  if (!rank) return <span className="subtle xs">Not in top 20</span>;
  const tone = rank <= 3 ? 'good' : rank <= 10 ? 'info' : 'neutral';
  return <span className={`pill ${tone} mono`}>#{rank}</span>;
}

function ImpactPill({ label, value }) {
  const tone = value === 'high' ? (label === 'impact' ? 'good' : 'warn')
    : value === 'low' ? (label === 'effort' ? 'good' : 'neutral')
    : 'info';
  return <span className={`pill ${tone}`}>{label}: {value}</span>;
}

function Check({ ok, label, detail }) {
  return (
    <div className="check-card">
      <span className={`check-icon ${ok ? 'ok' : 'no'}`}>{ok ? '✓' : '×'}</span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{label}</div>
        {detail ? <div className="xs muted" style={{ marginTop: 2, wordBreak: 'break-word' }}>{detail}</div> : null}
      </div>
    </div>
  );
}

export default function Report({ r }) {
  const assistants = r.engines.filter((e) => e.engine !== 'aio');
  const aio = r.engines.find((e) => e.engine === 'aio');
  const maxSov = Math.max(1, ...r.sov.map((s) => s.share));
  const maxDom = Math.max(1, ...r.domains.map((d) => d.answers));
  const leaveOut = r.targets.filter((t) => t.mentionsYou === false);
  const mention = r.targets.filter((t) => t.mentionsYou === true);
  const s = r.site || {};
  const engines = assistants.map((e) => e.engine);
  const date = new Date(r.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const planBy = String(r.planSource || '').startsWith('gemini') ? 'Gemini' : String(r.planSource || '').startsWith('claude') ? 'Claude' : r.planSource;

  return (
    <article className="stack-lg">
      {/* Executive Header */}
      <header className="stack">
        <div className="spread" style={{ alignItems: 'flex-start' }}>
          <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
            <SiteLogo name={r.brand?.name || r.domain} domain={r.domain} logo={s.logo} size="lg" />
            <div className="stack-sm">
              <div className="row" style={{ gap: 10 }}>
                <h1>{r.brand?.name || r.domain}</h1>
                <span className="pill info">AI Visibility Report</span>
              </div>
              {r.brand?.one_line ? <p className="muted" style={{ maxWidth: 720 }}>{r.brand.one_line}</p> : null}
              <div className="row-tight xs mono subtle">
                <span>{r.domain}</span>
                <span>·</span>
                <span>Market: {r.country}</span>
                <span>·</span>
                <span>{date}</span>
                <span>·</span>
                <span>{r.captures.ok}/{r.captures.total} answers</span>
                <span>·</span>
                <span>${Number(r.captures.costUsd || 0).toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>

        {r.summary ? (
          <div className="summary-card">
            <div className="xs" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--brand)', marginBottom: 6 }}>
              Executive Summary
            </div>
            {r.summary}
          </div>
        ) : null}
      </header>

      {/* Primary KPIs + Per-Engine Cards */}
      <section className="section" style={{ marginTop: 0 }}>
        <div className="section-head">
          <h2>Visibility scorecard</h2>
          <span className="xs subtle">Whisker bars show 95% Wilson confidence interval</span>
        </div>

        <div className="grid2" style={{ marginBottom: 14 }}>
          <div className="tile featured ring-card">
            <RadialRing value={r.overall.namedRate} color="var(--brand)" />
            <div style={{ minWidth: 0 }}>
              <div className="k">Named in AI answers</div>
              <div className="v" style={{ marginTop: 2 }}>{pct(r.overall.namedRate)}</div>
              <div className="r">Across {r.overall.answers} answers from {assistants.length} assistant{assistants.length === 1 ? '' : 's'}</div>
            </div>
          </div>
          <div className="tile ring-card">
            <RadialRing value={r.overall.citedRate} color="var(--good)" />
            <div style={{ minWidth: 0 }}>
              <div className="k">Linked as a source</div>
              <div className="v" style={{ marginTop: 2 }}>{pct(r.overall.citedRate)}</div>
              <div className="r">Answers citing a page on <span className="mono">{r.domain}</span></div>
            </div>
          </div>
        </div>

        <div className="hero-metrics">
          {assistants.map((e) => (
            <div className="tile" key={e.engine}>
              <div className="tile-top">
                <div className="k">{e.label}</div>
                <span className="xs mono subtle">{e.answers} answers</span>
              </div>
              <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
                <span className="v">{pct(e.namedRate)}</span>
                <span className="xs muted">named · <strong className="mono">{pct(e.citedRate)}</strong> linked</span>
              </div>
              <ConfidenceBar rate={e.namedRate} low={e.namedLow} high={e.namedHigh} />
            </div>
          ))}
          {aio ? (
            <div className="tile">
              <div className="tile-top">
                <div className="k">Google AI Overviews</div>
                <span className="xs mono subtle">{pct(aio.aioShownRate)} shown</span>
              </div>
              <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
                <span className="v">{pct(aio.citedRate)}</span>
                <span className="xs muted">cited · <strong className="mono">{pct(aio.namedRate)}</strong> named</span>
              </div>
              <ConfidenceBar rate={aio.citedRate} low={aio.citedLow} high={aio.citedHigh} />
            </div>
          ) : null}
        </div>
      </section>

      {/* Share of Voice */}
      <section className="section">
        <div className="section-head">
          <div>
            <h2>Share of voice</h2>
            <p className="xs subtle" style={{ marginTop: 2 }}>Share of all brand mentions across collected AI answers.</p>
          </div>
        </div>
        <div className="card sov-list">
          {r.sov.map((x, idx) => (
            <div className="sov-row" key={x.name} title={`${x.name}: ${x.answers} answers (${x.share}% share)`}>
              <span className="sov-rank">#{idx + 1}</span>
              <span className={`sov-name${x.isBrand ? ' brand' : ''}`}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span>
                {x.isBrand ? <span className="pill info" style={{ padding: '0 6px', fontSize: 10.5 }}>You</span> : null}
              </span>
              <div className="bar lg">
                <span style={{ width: `${(x.share / maxSov) * 100}%`, background: x.isBrand ? 'var(--brand)' : '#cbd5e1' }} />
              </div>
              <span className="sov-val">
                <strong style={{ color: x.isBrand ? 'var(--brand)' : 'var(--ink)' }}>{x.share}%</strong>{' '}
                <span className="xs subtle">({x.answers})</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Action Plan */}
      <section className="section">
        <div className="section-head">
          <div>
            <h2>Recommended action plan</h2>
            <p className="xs subtle" style={{ marginTop: 2 }}>Prioritized steps derived strictly from the findings in this report.</p>
          </div>
          <span className="pill neutral">Generated by {planBy}</span>
        </div>
        <ol className="action-list">
          {(r.actions || []).map((a, i) => (
            <li className="action-card" key={i}>
              <span className="action-num">{String(i + 1).padStart(2, '0')}</span>
              <div className="action-body">
                <div className="action-title">{a.title}</div>
                <div className="action-why">{a.why}</div>
                <div className="action-how">{a.how}</div>
                <div className="row-tight" style={{ marginTop: 4 }}>
                  <span className="pill neutral">{a.area}</span>
                  <ImpactPill label="impact" value={a.impact} />
                  <ImpactPill label="effort" value={a.effort} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Questions Buyers Ask */}
      <section className="section">
        <div className="section-head">
          <div>
            <h2>Questions buyers ask</h2>
            <p className="xs subtle" style={{ marginTop: 2 }}>Per-prompt visibility across engines, competitors winning, and sources cited.</p>
          </div>
        </div>
        <ReportQuestions questions={r.questions || []} engines={engines} />
      </section>

      {/* Outreach Targets */}
      <section className="section">
        <div className="section-head">
          <div>
            <h2>Citation outreach targets</h2>
            <p className="xs subtle" style={{ marginTop: 2 }}>Most-cited third-party pages checked for your brand name.</p>
          </div>
          <span className="pill warn">{leaveOut.length} missing your brand</span>
        </div>

        {leaveOut.length ? (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Type</th>
                  <th className="num">Answers</th>
                  <th>Engines</th>
                  <th>Triggered by</th>
                </tr>
              </thead>
              <tbody>
                {leaveOut.map((t) => (
                  <tr key={t.url}>
                    <td style={{ maxWidth: 340 }}>
                      <a href={t.url} target="_blank" rel="noreferrer" style={{ fontWeight: 550 }}>{t.title || t.url}</a>
                      <div className="xs mono subtle">{t.domain}</div>
                    </td>
                    <td><span className="pill neutral">{t.type}</span></td>
                    <td className="num"><strong>{t.answers}</strong></td>
                    <td className="xs muted">{t.engines.join(', ')}</td>
                    <td className="xs muted" style={{ maxWidth: 280 }}>{t.questions.join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card muted small">None of the checked third-party pages omitted your brand.</div>
        )}

        {mention.length ? (
          <p className="xs muted" style={{ marginTop: 10 }}>
            Already mention you: <span className="mono">{mention.map((t) => t.domain).join(', ')}</span>.
          </p>
        ) : null}
      </section>

      {/* Top Cited Domains & Own Pages */}
      <section className="section">
        <div className="grid2" style={{ alignItems: 'start' }}>
          <div>
            <div className="section-head">
              <h2>Top cited domains</h2>
              <span className="xs subtle">Relative citation volume</span>
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Type</th>
                    <th className="num">Answers</th>
                    <th className="num">Named you</th>
                  </tr>
                </thead>
                <tbody>
                  {r.domains.slice(0, 20).map((d) => (
                    <tr key={d.domain}>
                      <td className="mono" style={{ fontSize: 12.5, fontWeight: 500 }}>{d.domain}</td>
                      <td><span className="xs muted">{d.type}</span></td>
                      <td className="num">
                        <div className="inline-bar">
                          <span className="mini-bar"><span style={{ width: `${(d.answers / maxDom) * 100}%` }} /></span>
                          <span>{d.answers}</span>
                        </div>
                      </td>
                      <td className="num" style={{ color: d.namedYou > 0 ? 'var(--good)' : 'var(--ink-3)', fontWeight: d.namedYou > 0 ? 600 : 400 }}>
                        {d.namedYou}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div className="section-head">
              <h2>Your pages cited</h2>
              <span className="xs mono subtle">{r.ownPages.length} pages</span>
            </div>
            {r.ownPages.length ? (
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>Page URL</th>
                      <th className="num">Answers</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.ownPages.map((o) => (
                      <tr key={o.url}>
                        <td className="mono" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                          <a href={o.url} target="_blank" rel="noreferrer">{o.url.replace(/^https?:\/\/(www\.)?/, '')}</a>
                        </td>
                        <td className="num"><strong>{o.answers}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="card muted small">No AI answers linked directly to <span className="mono">{r.domain}</span>.</div>
            )}
            {r.reviewSites.length ? (
              <div className="alert info" style={{ marginTop: 12 }}>
                <div>
                  <strong>Review platforms cited:</strong> {r.reviewSites.map((d) => d.domain).join(', ')}. Keep profiles complete with fresh reviews.
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Google Searches */}
      {r.keywords?.length ? (
        <section className="section">
          <div className="section-head">
            <div>
              <h2>Google searches &amp; AI Overviews</h2>
              <p className="xs subtle" style={{ marginTop: 2 }}>Organic ranking alongside AI Overview presence and citations.</p>
            </div>
          </div>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Search query</th>
                  <th className="num">AIO shown</th>
                  <th className="num">Links to you</th>
                  <th>Best organic rank</th>
                  <th>Top cited sources</th>
                </tr>
              </thead>
              <tbody>
                {r.keywords.map((k) => (
                  <tr key={k.i}>
                    <td style={{ fontWeight: 500 }}>{k.text}</td>
                    <td className="num">{k.aioShown}/{k.captures}</td>
                    <td className="num" style={{ color: k.cited > 0 ? 'var(--good)' : 'var(--ink-3)', fontWeight: k.cited > 0 ? 600 : 400 }}>
                      {k.aioShown ? `${k.cited}/${k.aioShown}` : '–'}
                    </td>
                    <td><RankBadge rank={k.bestRank} /></td>
                    <td className="xs mono subtle">{k.topSources.slice(0, 3).map((d) => d.domain).join(', ') || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Site Checks */}
      <section className="section">
        <div className="section-head">
          <h2>AI crawler &amp; technical readiness</h2>
          <span className="xs subtle">{(s.pagesRead || []).length} pages inspected</span>
        </div>
        <div className="check-grid">
          <Check
            ok={!s.aiBotsBlocked?.length}
            label="AI crawlers allowed"
            detail={s.aiBotsBlocked?.length ? `Blocked in robots.txt: ${s.aiBotsBlocked.join(', ')}` : s.robotsFound ? 'robots.txt permits all checked AI bots' : 'No robots.txt detected'}
          />
          <Check ok={s.llmsTxt} label="llms.txt published" detail={s.llmsTxt ? 'Found at /llms.txt' : 'Missing /llms.txt summary file'} />
          <Check ok={s.sitemap} label="XML sitemap" detail={s.sitemap ? `${s.sitemapUrls} URLs indexed` : 'Missing /sitemap.xml'} />
          <Check ok={s.hasOrganizationSchema} label="Organization schema" detail={s.hasOrganizationSchema ? 'Found on home page' : 'Add Organization JSON-LD'} />
          <Check ok={s.hasFaqSchema} label="FAQPage schema" detail={s.hasFaqSchema ? 'Found on inspected pages' : 'Missing FAQPage JSON-LD'} />
          <Check ok={s.hasProductSchema} label="Product / Software schema" detail={s.hasProductSchema ? 'Found on inspected pages' : 'Missing Product/SoftwareApplication JSON-LD'} />
          <Check ok={Boolean(s.description)} label="Home meta description" detail={s.description ? s.description.slice(0, 120) : 'Missing meta description tag'} />
        </div>
      </section>

      {/* Methodology */}
      <section className="section">
        <div className="card card-tight muted xs" style={{ lineHeight: 1.65 }}>
          <strong style={{ color: 'var(--ink)' }}>Methodology · </strong>
          {r.captures.ok} answers collected ({r.captures.failed} failed) on {date}: each question asked {r.samples} time(s) in{' '}
          {assistants.map((e) => e.label).join(', ')}
          {aio ? ', and each search run on Google with AI Overviews' : ''}. Single snapshots carry sampling noise, so scorecard tiles include
          a 95% Wilson confidence interval. &ldquo;Named&rdquo; means the answer mentions {r.brand?.name}; &ldquo;linked&rdquo; means it cites{' '}
          <span className="mono">{r.domain}</span>. Capture cost: <span className="mono">${Number(r.captures.costUsd || 0).toFixed(2)}</span>.
          Action plan written by {planBy}.
        </div>
      </section>
    </article>
  );
}
