import Header from '../components/Header.js';
import NewAuditForm from '../components/NewAuditForm.js';
import { missingSettings, config } from '../lib/config.js';

export const dynamic = 'force-dynamic';

const STATUS = { draft: 'Draft: check the questions', capturing: 'Collecting answers', analysing: 'Writing report', ready: 'Report ready', failed: 'Failed' };

export default async function Home() {
  const missing = missingSettings();
  let audits = [];
  let spend = null;
  let dbError = null;
  if (!missing.includes('DATABASE_URL')) {
    try {
      const { db } = await import('../lib/db.js');
      const { monthSpend } = await import('../lib/jobs.js');
      audits = await db()`select id, domain, brand->>'name' as brand, status, created_at from snap.audits order by created_at desc limit 100`;
      spend = await monthSpend();
    } catch (e) {
      dbError = String(e?.message || e);
    }
  }
  return (
    <>
      <Header />
      <main>
        <h1>AEO Snapshot</h1>
        <p className="muted">Enter a company website. The app drafts the buyer questions, asks ChatGPT, Gemini and Google AI Overviews, and writes a report on where the company stands and what to fix.</p>
        {missing.length ? <p className="card error">Settings missing on the server: {missing.join(', ')}. See the README.</p> : null}
        {dbError ? <p className="card error">Database error: {dbError}</p> : null}
        <NewAuditForm />
        <h2>Audits</h2>
        {spend !== null ? <p className="small muted">Spent on captures this month: ${spend.toFixed(2)} of ${config.monthlyCapUsd} cap.</p> : null}
        {audits.length ? (
          <div className="tablewrap"><table>
            <thead><tr><th>Company</th><th>Website</th><th>Status</th><th>Created</th></tr></thead>
            <tbody>{audits.map((a) => (
              <tr key={a.id}><td><a href={`/audits/${a.id}`}>{a.brand || a.domain}</a></td><td>{a.domain}</td>
                <td>{STATUS[a.status] || a.status}</td><td>{new Date(a.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">No audits yet.</p>}
      </main>
    </>
  );
}
