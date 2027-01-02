import { db } from './db.js';
import { config, ENGINES } from './config.js';
import * as cap from './capture.js';
import { analyse } from './analyze.js';

const WORKER_LOCK_KEY = 'worker_lock';
const USE_FREE = process.env.TREG_USE_FREE !== 'false';

export function plannedJobs(audit) {
  const engines = (audit.engines || ENGINES).filter((e) => ENGINES.includes(e));
  const rows = [];
  for (const engine of engines) {
    const list = engine === 'aio' ? audit.keywords.map((k) => (typeof k === 'string' ? k : k.text)) : audit.questions.map((q) => q.text);
    const n = config.samplesFor(engine, audit.samples);
    list.forEach((query, i) => { if (query?.trim()) for (let s = 1; s <= n; s++) rows.push({ engine, item_index: i, sample_no: s, query: query.trim() }); });
  }
  return rows;
}

export function estimateCost(audit) {
  return plannedJobs(audit).reduce((sum, j) => sum + config.cost[j.engine], 0);
}

export async function monthSpend() {
  const [r] = await db()`select usd from snap.month_spend`;
  return Number(r?.usd || 0);
}

// Spend committed by audits that are still capturing (planned cost not yet spent).
async function reservedSpend() {
  const [r] = await db()`
    select coalesce(sum(case engine when 'chatgpt' then ${config.cost.chatgpt}::numeric when 'gemini' then ${config.cost.gemini}::numeric
      when 'perplexity' then ${config.cost.perplexity}::numeric else ${config.cost.aio}::numeric end), 0) as usd
    from snap.jobs where status in ('pending','submitted')`;
  return Number(r?.usd || 0);
}

export async function startAudit(id) {
  const sql = db();
  const [audit] = await sql`select * from snap.audits where id = ${id}`;
  if (!audit) throw new Error('Audit not found');
  if (audit.status !== 'draft') throw new Error(`This audit is already ${audit.status}`);
  const rows = plannedJobs(audit);
  if (!rows.length) throw new Error('Add at least one question or search first');
  const est = rows.reduce((s, j) => s + config.cost[j.engine], 0);
  const committed = (await monthSpend()) + (await reservedSpend());
  if (committed + est > config.monthlyCapUsd) {
    throw new Error(`This audit (about $${est.toFixed(2)}) would pass the monthly cap of $${config.monthlyCapUsd} ($${committed.toFixed(2)} already spent or committed). Raise MONTHLY_CAP_USD or wait for next month.`);
  }
  await sql.begin(async (tx) => {
    await tx`insert into snap.jobs ${tx(rows.map((r) => ({ ...r, audit_id: id })), 'audit_id', 'engine', 'item_index', 'sample_no', 'query')}`;
    await tx`update snap.audits set status = 'capturing', est_cost_usd = ${est}, started_at = now(), error = null where id = ${id}`;
  });
  return { jobs: rows.length, estCost: est };
}

// Fast check so /api/worker skips immediately when nothing is ready or another worker holds the lease.
export async function hasWork() {
  const sql = db();
  const [r] = await sql`
    select (
      exists (
        select 1 from snap.jobs
        where ((status = 'pending') or (status = 'submitted' and next_poll_at <= now()))
          and (locked_until is null or locked_until < now())
      )
      or exists (
        select 1 from snap.audits a
        where a.status = 'capturing'
          and not exists (select 1 from snap.jobs j where j.audit_id = a.id and j.status in ('pending','submitted'))
      )
    ) as has_work,
    exists (
      select 1 from snap.state where key = ${WORKER_LOCK_KEY} and at > now()
    ) as is_locked`;
  return Boolean(r?.has_work) && !r?.is_locked;
}

async function acquireWorkerLock(seconds = 180) {
  const sql = db();
  await sql`insert into snap.state (key, at) values (${WORKER_LOCK_KEY}, 'epoch') on conflict do nothing`;
  const [got] = await sql`
    update snap.state
    set at = now() + (${seconds}::int * interval '1 second')
    where key = ${WORKER_LOCK_KEY} and at <= now()
    returning key`;
  return Boolean(got);
}

async function releaseWorkerLock() {
  try {
    await db()`update snap.state set at = 'epoch' where key = ${WORKER_LOCK_KEY}`;
  } catch { /* lease expires automatically */ }
}

async function claim(limit) {
  // Polls of submitted ChatGPT tasks always go; new captures only while under the monthly cap.
  const underCap = (await monthSpend()) < config.monthlyCapUsd;
  return db()`
    with c as (
      select id from snap.jobs
      where ((status = 'pending' and ${underCap}) or (status = 'submitted' and next_poll_at <= now()))
        and (locked_until is null or locked_until < now())
      order by (status = 'submitted') desc, id
      limit ${limit}
      for update skip locked
    )
    update snap.jobs j set locked_until = now() + interval '5 minutes'
    from c where j.id = c.id
    returning j.*, (select country from snap.audits a where a.id = j.audit_id) as country`;
}

async function runOne(job) {
  const sql = db();
  let r;
  try {
    if (job.engine === 'chatgpt') r = job.status === 'submitted' ? await cap.chatgptPoll(job.task_id) : await cap.chatgpt(job.query, job.country);
    else if (job.engine === 'gemini') r = await cap.gemini(job.query, job.country);
    else if (job.engine === 'perplexity') r = await cap.perplexity(job.query, job.country);
    else r = await cap.googleAio(job.query, job.country);
  } catch (e) {
    r = { kind: 'retry', error: String(e?.message || e) };
  }

  if (r.kind === 'ok') {
    await sql`update snap.jobs set status = 'ok', answer = ${r.answer}, sources = ${sql.json(r.sources || [])},
      organic = ${r.organic ? sql.json(r.organic) : null}, cost_usd = ${r.cost ?? config.cost[job.engine]},
      error = null, done_at = now(), locked_until = null where id = ${job.id}`;
    await sql`update snap.audits set note = null where id = ${job.audit_id} and note is not null`;
  } else if (r.kind === 'submitted') {
    await sql`update snap.jobs set status = 'submitted', task_id = ${r.taskId}, submitted_at = now(),
      next_poll_at = now() + interval '60 seconds', locked_until = null where id = ${job.id}`;
  } else if (r.kind === 'running') {
    // Give up on a task after 40 minutes and submit it again.
    await sql`update snap.jobs set
      status = case when submitted_at < now() - interval '40 minutes' then 'pending' else 'submitted' end,
      next_poll_at = now() + interval '45 seconds', locked_until = null where id = ${job.id}`;
  } else if (r.kind === 'balance' || r.kind === 'retry' || r.kind === 'auth') {
    // Nothing charged: back in the queue without using up an attempt.
    // On balance/auth errors, pause the entire audit's pending queue so we don't spin Vercel nonstop.
    if (r.kind === 'balance') {
      await sql`update snap.jobs set status = 'pending', error = ${r.error},
        locked_until = now() + interval '60 minutes' where audit_id = ${job.audit_id} and status = 'pending'`;
      await sql`update snap.audits set note = 'The capture service reports no balance; captures pause for 1 hour between checks.' where id = ${job.audit_id}`;
    } else if (r.kind === 'auth') {
      await sql`update snap.jobs set status = 'pending', error = ${r.error},
        locked_until = now() + interval '30 minutes' where audit_id = ${job.audit_id} and status = 'pending'`;
      await sql`update snap.audits set note = 'The capture service rejected TREG_TOKEN. Fix the key; captures resume within 30 minutes.' where id = ${job.audit_id}`;
    } else {
      await sql`update snap.jobs set status = 'pending', error = ${r.error},
        locked_until = now() + interval '5 minutes' where id = ${job.id}`;
    }
  } else {
    // A real error: count an attempt and try again later, up to the attempt limit.
    await sql`update snap.jobs set
      attempts = attempts + 1,
      status = case when attempts + 1 >= ${config.maxAttempts} then 'failed' else 'pending' end,
      done_at = case when attempts + 1 >= ${config.maxAttempts} then now() end,
      error = ${r.error || 'unknown error'}, locked_until = now() + interval '2 minutes' where id = ${job.id}`;
  }
  return r.kind;
}

async function pool(items, size, fn, deadline) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length && Date.now() < deadline) {
      const it = items[i++];
      const kind = await fn(it);
      out.push(kind);
      // Stop claiming further items in this round if balance/auth failed.
      if (kind === 'balance' || kind === 'auth') break;
    }
  }));
  return out;
}

export async function workerTick({ budgetMs = 120000 } = {}) {
  if (!(await acquireWorkerLock(Math.ceil(budgetMs / 1000) + 45))) {
    return { skipped: 'locked', counts: {}, finished: [] };
  }
  try {
    const deadline = Date.now() + budgetMs;
    const counts = {};
    const batchSize = USE_FREE ? 6 : 12;
    const concurrency = USE_FREE ? 1 : 4; // treg :free enforces 1 concurrent free call.

    while (Date.now() < deadline - 25000) {
      const jobs = await claim(batchSize);
      if (!jobs.length) break;
      const kinds = await pool(jobs, concurrency, runOne, deadline - 15000);
      kinds.forEach((k) => { counts[k] = (counts[k] || 0) + 1; });
      if (kinds.includes('balance') || kinds.includes('auth')) break;
      if (jobs.every((j) => j.status === 'submitted') && kinds.every((k) => k === 'running')) break;
      if (USE_FREE && kinds.every((k) => k === 'retry')) break;
    }
    const finished = await finaliseReady();
    return { counts, finished };
  } finally {
    await releaseWorkerLock();
  }
}

export async function finaliseReady() {
  const sql = db();
  const ready = await sql`
    update snap.audits a set status = 'analysing'
    where a.status = 'capturing'
      and not exists (select 1 from snap.jobs j where j.audit_id = a.id and j.status in ('pending','submitted'))
    returning id`;
  for (const { id } of ready) await buildReport(id);
  return ready.map((r) => r.id);
}

export async function buildReport(id) {
  const sql = db();
  try {
    const [audit] = await sql`select * from snap.audits where id = ${id}`;
    const jobs = await sql`select id, engine, item_index, sample_no, query, status, answer, sources, organic, cost_usd from snap.jobs where audit_id = ${id}`;
    const report = await analyse(audit, jobs);
    await sql`update snap.audits set status = 'ready', report = ${sql.json(report)}, finished_at = now(), error = null where id = ${id}`;
  } catch (e) {
    await sql`update snap.audits set status = 'failed', error = ${String(e?.message || e).slice(0, 1000)}, finished_at = now() where id = ${id}`;
  }
}

export async function progress(id) {
  return db()`
    select engine, count(*)::int as total,
      count(*) filter (where status = 'ok')::int as ok,
      count(*) filter (where status = 'failed')::int as failed
    from snap.jobs where audit_id = ${id} group by engine order by engine`;
}
