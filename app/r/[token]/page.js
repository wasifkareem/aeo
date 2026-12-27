import { notFound } from 'next/navigation';
import Report from '../../../components/Report.js';
import { db } from '../../../lib/db.js';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'AEO report', robots: { index: false, follow: false } };

// Read-only report for anyone with the link.
export default async function Shared({ params }) {
  const { token } = await params;
  if (!/^[0-9a-f]{24}$/.test(token)) notFound();
  const [a] = await db()`select report from snap.audits where share_token = ${token} and status = 'ready'`;
  if (!a?.report) notFound();
  return <main><Report r={a.report} /></main>;
}
