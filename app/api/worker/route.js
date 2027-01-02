import { NextResponse, after } from 'next/server';
import { cookies } from 'next/headers';
import { hasWork, workerTick } from '../../../lib/jobs.js';
import { COOKIE, isAuthed, workerAuthed } from '../../../lib/auth.js';

export const maxDuration = 180;

// Called by the SQL-gated Supabase scheduler (header x-worker-secret), or by a signed-in user.
// Exits immediately with 200 if nothing is runnable or another worker already holds the lease.
async function handle(req) {
  const jar = await cookies();
  if (!workerAuthed(req) && !(await isAuthed(jar.get(COOKIE)?.value))) {
    return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  }
  const runnable = await hasWork().catch(() => false);
  if (!runnable) {
    return NextResponse.json({ skipped: true }, { status: 200 });
  }
  after(() => workerTick({ budgetMs: 120000 }).catch(() => {}));
  return NextResponse.json({ started: true }, { status: 202 });
}
export const GET = handle;
export const POST = handle;
