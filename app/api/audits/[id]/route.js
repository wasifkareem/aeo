import { NextResponse, after } from 'next/server';
import { db } from '../../../../lib/db.js';
import { startAudit, workerTick, buildReport } from '../../../../lib/jobs.js';
import { ENGINES } from '../../../../lib/config.js';

export const maxDuration = 300;

const clean = (s, n = 300) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Save the edited draft.
export async function PATCH(req, { params }) {
  const { id } = await params;
  try {
    const b = await req.json();
    const sql = db();
    const [a] = await sql`select status from snap.audits where id = ${id}`;
    if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (a.status !== 'draft') return NextResponse.json({ error: 'Only a draft can be edited' }, { status: 400 });
    const brand = { ...b.brand, name: clean(b.brand?.name, 120), aliases: (b.brand?.aliases || []).map((x) => clean(x, 80)).filter(Boolean).slice(0, 8) };
    const competitors = (b.competitors || []).map((c) => ({ name: clean(c.name, 80), domain: clean(c.domain, 120) })).filter((c) => c.name).slice(0, 10);
    const questions = (b.questions || []).map((q) => ({ text: clean(q.text), group: clean(q.group, 40) })).filter((q) => q.text).slice(0, 80);
    const keywords = (b.keywords || []).map((k) => clean(k, 150)).filter(Boolean).slice(0, 40);
    const engines = (b.engines || []).filter((e) => ENGINES.includes(e));
    const samples = Math.min(3, Math.max(1, Number(b.samples) || 2));
    await sql`update snap.audits set brand = ${sql.json(brand)}, competitors = ${sql.json(competitors)}, questions = ${sql.json(questions)},
      keywords = ${sql.json(keywords)}, engines = ${sql.json(engines.length ? engines : ENGINES)}, samples = ${samples} where id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 400 });
  }
}

// action=run starts captures; action=rebuild rebuilds the report from the captured answers.
export async function POST(req, { params }) {
  const { id } = await params;
  const { action } = await req.json().catch(() => ({}));
  try {
    if (action === 'run') {
      const r = await startAudit(id);
      after(() => workerTick({ budgetMs: 240000 }).catch(() => {}));
      return NextResponse.json(r);
    }
    if (action === 'rebuild') {
      const sql = db();
      const [a] = await sql`update snap.audits set status = 'analysing' where id = ${id} and status in ('ready','failed') returning id`;
      if (!a) return NextResponse.json({ error: 'Only a finished audit can be rebuilt' }, { status: 400 });
      await buildReport(id);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 400 });
  }
}
