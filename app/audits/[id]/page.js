import { notFound } from 'next/navigation';
import Header from '../../../components/Header.js';
import DraftEditor from '../../../components/DraftEditor.js';
import Progress from '../../../components/Progress.js';
import Report from '../../../components/Report.js';
import ReportTools from '../../../components/ReportTools.js';
import { db } from '../../../lib/db.js';
import { config } from '../../../lib/config.js';

export const dynamic = 'force-dynamic';

export default async function AuditPage({ params }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [a] = await db()`select * from snap.audits where id = ${id}`;
  if (!a) notFound();
  return (
    <>
      <Header />
      <main>
        {a.status === 'draft' ? (
          <DraftEditor audit={JSON.parse(JSON.stringify(a))} cost={config.cost} cap={config.monthlyCapUsd} />
        ) : a.status === 'capturing' || a.status === 'analysing' ? (
          <Progress id={a.id} name={a.brand?.name || a.domain} domain={a.domain} logo={a.site?.logo} />
        ) : (
          <>
            <ReportTools id={a.id} shareToken={a.share_token} />
            {a.status === 'failed' ? <p className="card error">The report could not be built: {a.error}</p> : null}
            {a.report ? <Report r={a.report} /> : null}
          </>
        )}
      </main>
    </>
  );
}
