// The report. Pure rendering from the stored report JSON, so the shared page shows exactly the same thing.
const STATUS = {
  'competitors win': ['bad', 'Competitors win'], 'nobody named': ['warn', 'Nobody named'],
  sometimes: ['info', 'Sometimes'], strong: ['good', 'Strong'], 'no data': ['', 'No data'],
};
const ORDER = ['competitors win', 'nobody named', 'sometimes', 'strong', 'no data'];
const short = (e) => ({ chatgpt: 'ChatGPT', gemini: 'Gemini', perplexity: 'Perplexity' }[e] || e);
const p = (x) => (x == null ? '–' : `${Math.round(x)}%`);
const range = (lo, hi) => (lo == null ? '' : `likely ${Math.round(lo)}–${Math.round(hi)}%`);

function Check({ ok, label, detail }) {
  return (
    <li><span className={`pill ${ok ? 'good' : 'bad'}`}>{ok ? '✓ Yes' : '✗ No'}</span> {label}{detail ? <span className="muted small"> · {detail}</span> : null}</li>
  );
}

export default function Report({ r }) {
  const assistants = r.engines.filter((e) => e.engine !== 'aio');
  const aio = r.engines.find((e) => e.engine === 'aio');
  const maxSov = Math.max(1, ...r.sov.map((s) => s.share));
  const qs = [...r.questions].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const counts = Object.fromEntries(ORDER.map((s) => [s, r.questions.filter((q) => q.status === s).length]));
  const leaveOut = r.targets.filter((t) => t.mentionsYou === false);
  const mention = r.targets.filter((t) => t.mentionsYou === true);
  const s = r.site || {};
  const engines = assistants.map((e) => e.engine);
  const date = new Date(r.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <article>
      <div className="spread">
        <div>
          <h1>{r.brand?.name || r.domain}: AI visibility snapshot</h1>
          <p className="muted">{r.domain} · buyers in {r.country} · {date}</p>
        </div>
      </div>
      {r.summary ? <p className="card">{r.summary}</p> : null}

      <h2>Where you stand</h2>
      <div className="tiles">
        <div className="tile"><div className="k">Named in AI answers</div><div className="v">{p(r.overall.namedRate)}</div>
          <div className="r">of {r.overall.answers} answers from {assistants.length} assistants</div></div>
        <div className="tile"><div className="k">Linked as a source</div><div className="v">{p(r.overall.citedRate)}</div>
          <div className="r">answers that link to {r.domain}</div></div>
        {assistants.map((e) => (
          <div className="tile" key={e.engine}><div className="k">{e.label}</div>
            <div className="v">{p(e.namedRate)}</div>
            <div className="r">named, {range(e.namedLow, e.namedHigh)}</div>
            <div className="r">linked {p(e.citedRate)} · {e.answers} answers</div></div>
        ))}
        {aio ? (
          <div className="tile"><div className="k">Google AI Overviews</div><div className="v">{p(aio.citedRate)}</div>
            <div className="r">of overviews link to you, {range(aio.citedLow, aio.citedHigh)}</div>
            <div className="r">overview shown on {p(aio.aioShownRate)} of searches</div></div>
        ) : null}
      </div>

      <h2>Share of voice</h2>
      <p className="small muted">Answers that name each company, across all assistants. You in blue.</p>
      <div className="card sov">
        {r.sov.map((x) => (
          <div key={x.name} style={{ display: 'contents' }} title={`${x.name}: named in ${x.answers} answers (${x.share}% of all brand mentions)`}>
            <span style={{ fontWeight: x.isBrand ? 650 : 400 }}>{x.name}</span>
            <div className="bar"><span style={{ width: `${(x.share / maxSov) * 100}%`, background: x.isBrand ? 'var(--brand)' : 'var(--other)' }} /></div>
            <span className="small">{x.share}%</span>
          </div>
        ))}
      </div>

      <h2>What to do next</h2>
      <ol className="card actions">
        {(r.actions || []).map((a, i) => (
          <li key={i}><b>{a.title}</b><div>{a.why}</div><div className="muted small">{a.how}</div>
            <div className="meta row"><span className="pill">{a.area}</span><span className="pill">impact: {a.impact}</span><span className="pill">effort: {a.effort}</span></div></li>
        ))}
      </ol>

      <h2>Questions buyers ask</h2>
      <p className="small muted">
        Competitors win {counts['competitors win']} · nobody named {counts['nobody named']} · you sometimes {counts.sometimes} · you strong {counts.strong}.
        Numbers are answers naming you out of answers collected.
      </p>
      <div className="tablewrap"><table>
        <thead><tr><th>Question</th><th>Result</th>{engines.map((e) => <th key={e} className="num">{short(e)}</th>)}<th>Competitors named</th><th>Sources cited most</th></tr></thead>
        <tbody>{qs.map((q) => (
          <tr key={q.i}><td>{q.text}<div className="small muted">{q.group}</div></td>
            <td><span className={`pill ${STATUS[q.status]?.[0] || ''}`}>{STATUS[q.status]?.[1] || q.status}</span></td>
            {engines.map((e) => <td key={e} className="num">{q.per?.[e]?.n ? `${q.per[e].named}/${q.per[e].n}` : '–'}</td>)}
            <td className="small">{q.competitors.slice(0, 3).map((c) => c.name).join(', ') || '–'}</td>
            <td className="small">{q.topSources.slice(0, 3).map((d) => d.domain).join(', ') || '–'}</td></tr>
        ))}</tbody>
      </table></div>

      <h2>Pages the assistants cite that leave you out</h2>
      <p className="small muted">The most-cited outside pages, checked for your name. Each one is a listing, review or outreach target.</p>
      {leaveOut.length ? (
        <div className="tablewrap"><table>
          <thead><tr><th>Page</th><th>Type</th><th className="num">Answers citing it</th><th>Seen in</th><th>For questions like</th></tr></thead>
          <tbody>{leaveOut.map((t) => (
            <tr key={t.url}><td><a href={t.url} target="_blank" rel="noreferrer">{t.title || t.url}</a><div className="small muted">{t.domain}</div></td>
              <td className="small">{t.type}</td><td className="num">{t.answers}</td><td className="small">{t.engines.join(', ')}</td>
              <td className="small">{t.questions.join(' · ')}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <p className="muted">None found among the pages checked.</p>}
      {mention.length ? <p className="small muted">Already mention you: {mention.map((t) => t.domain).join(', ')}.</p> : null}

      <div className="grid2">
        <div>
          <h2>Websites cited most</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Website</th><th>Type</th><th className="num">Answers</th><th className="num">Of those, naming you</th></tr></thead>
            <tbody>{r.domains.slice(0, 20).map((d) => (
              <tr key={d.domain}><td>{d.domain}</td><td className="small">{d.type}</td><td className="num">{d.answers}</td><td className="num">{d.namedYou}</td></tr>
            ))}</tbody>
          </table></div>
        </div>
        <div>
          <h2>Your pages cited</h2>
          {r.ownPages.length ? (
            <div className="tablewrap"><table>
              <thead><tr><th>Page</th><th className="num">Answers</th></tr></thead>
              <tbody>{r.ownPages.map((o) => (
                <tr key={o.url}><td className="small"><a href={o.url} target="_blank" rel="noreferrer">{o.url.replace(/^https?:\/\/(www\.)?/, '')}</a></td><td className="num">{o.answers}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <p className="muted">No answer linked to your site.</p>}
          {r.reviewSites.length ? <p className="small">Review sites the answers cite: {r.reviewSites.map((d) => d.domain).join(', ')}. Make sure you have a complete profile and recent reviews on each.</p> : null}
        </div>
      </div>

      {r.keywords?.length ? (
        <>
          <h2>Google searches</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Search</th><th className="num">AI Overview shown</th><th className="num">Links to you</th><th className="num">Your best Google rank</th><th>Sources cited most</th></tr></thead>
            <tbody>{r.keywords.map((k) => (
              <tr key={k.i}><td>{k.text}</td><td className="num">{k.aioShown}/{k.captures}</td><td className="num">{k.aioShown ? `${k.cited}/${k.aioShown}` : '–'}</td>
                <td className="num">{k.bestRank ?? 'not in top 20'}</td><td className="small">{k.topSources.slice(0, 3).map((d) => d.domain).join(', ') || '–'}</td></tr>
            ))}</tbody>
          </table></div>
        </>
      ) : null}

      <h2>Site checks</h2>
      <ul className="card checks" style={{ listStyle: 'none', paddingLeft: 18 }}>
        <Check ok={!s.aiBotsBlocked?.length} label="AI crawlers can read the site" detail={s.aiBotsBlocked?.length ? `blocked: ${s.aiBotsBlocked.join(', ')}` : s.robotsFound ? 'robots.txt allows them' : 'no robots.txt'} />
        <Check ok={s.llmsTxt} label="llms.txt published" />
        <Check ok={s.sitemap} label="XML sitemap" detail={s.sitemap ? `${s.sitemapUrls} addresses` : ''} />
        <Check ok={s.hasOrganizationSchema} label="Organization markup on the home page" />
        <Check ok={s.hasFaqSchema} label="FAQ markup on the pages read" />
        <Check ok={s.hasProductSchema} label="Product or software markup" />
        <Check ok={Boolean(s.description)} label="Home page meta description" detail={s.description ? s.description.slice(0, 120) : ''} />
      </ul>

      <h2>How this was measured</h2>
      <p className="small muted">
        {r.captures.ok} answers collected ({r.captures.failed} failed) on {date}: each question asked {r.samples} time(s) in ChatGPT and Gemini, once in Perplexity
        (its API with web search), and each search run on Google with AI Overviews. A single snapshot is noisy, so rates show a likely range.
        "Named" means the answer mentions {r.brand?.name}; "linked" means it cites a page on {r.domain}. Capture cost about ${r.captures.costUsd}.
        Action plan written by {String(r.planSource || '').startsWith('gemini') ? 'Gemini from the findings above' : String(r.planSource || '').startsWith('claude') ? 'Claude from the findings above' : r.planSource}.
      </p>
    </article>
  );
}
