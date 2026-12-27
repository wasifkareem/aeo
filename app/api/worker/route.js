import { NextResponse, after } from 'next/server';
import { cookies } from 'next/headers';
import { workerTick } from '../../../lib/jobs.js';
import { COOKIE, isAuthed, workerAuthed } from '../../../lib/auth.js';

export const maxDuration = 300;

// Called once a minute by the Supabase scheduler (header x-worker-secret), or by a signed-in user.
// It answers at once and does the work after the response, so the scheduler's short timeout doesn't cut it off.
async function handle(req) {
  const jar = await cookies();
  if (!workerAuthed(req) && !(await isAuthed(jar.get(COOKIE)?.value))) return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  after(() => workerTick({ budgetMs: 240000 }).catch(() => {}));
  return NextResponse.json({ started: true }, { status: 202 });
}
export const GET = handle;
export const POST = handle;
