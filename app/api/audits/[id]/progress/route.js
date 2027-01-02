import { NextResponse, after } from 'next/server';
import { db } from '../../../../../lib/db.js';
import { progress, workerTick } from '../../../../../lib/jobs.js';

export const maxDuration = 180;

// Progress for the open page. While someone watches, it also starts a worker run at most once a minute,
// so an audit finishes even without the scheduler (the worker_lock lease prevents overlapping runs).
export async function GET(_req, { params }) {
  const { id } = await params;
  const sql = db();
  const [a] = await sql`select status, note, error, est_cost_usd from snap.audits where id = ${id}`;
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (a.status === 'capturing') {
    const [go] = await sql`update snap.state set at = now() where key = 'tick' and at < now() - interval '55 seconds' returning key`;
    if (go) after(() => workerTick({ budgetMs: 120000 }).catch(() => {}));
  }
  return NextResponse.json({ status: a.status, note: a.note, error: a.error, estCost: Number(a.est_cost_usd || 0), engines: await progress(id) });
}
