import { db } from './db.js';
import { config, ENGINES } from './config.js';
import * as cap from './capture.js';
import { analyse } from './analyze.js';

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
    update snap.jobs j set locked_until = now() + interval '5 minutes',
      attempts = j.attempts + case when j.status = 'pending' then 1 else 0 end
    from c where j.id = c.id
    returning j.*, (select country from snap.audits a where a.id = j.audit_id) as country`;
}

async function runOne(job) {
  const sql = db();
  let r;
  try {
    if (job.engine === 'chatgpt') r = job.status === 'submitted' ? await cap.chatgptPoll(job.task_id) : await cap.chatgptSubmit(job.query, job.country);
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
    // Nothing charged: back in the queue without using up an attempt, and wait before trying again.
    await sql`update snap.jobs set status = 'pending', attempts = greatest(attempts - 1, 0), error = ${r.error},
      locked_until = now() + ${r.kind === 'retry' ? '1 minute' : '10 minutes'}::interval where id = ${job.id}`;
    const note = r.kind === 'balance' ? 'The capture service reports no balance; captures resume once it is topped up.'
      : r.kind === 'auth' ? 'The capture service rejected the key (TREG_TOKEN). Fix the key in the server settings; captures resume within 10 minutes.' : null;
    if (note) await sql`update snap.audits set note = ${note} where id = ${job.audit_id}`;
  } else {
    // A real error: try again later, up to the attempt limit.
    await sql`update snap.jobs set
      status = case when attempts >= ${config.maxAttempts} then 'failed' else 'pending' end,
      done_at = case when attempts >= ${config.maxAttempts} then now() end,
      error = ${r.error || 'unknown error'}, locked_until = now() + interval '1 minute' where id = ${job.id}`;
  }
  return r.kind;
}

async function pool(items, size, fn, deadline) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length && Date.now() < deadline) { const it = items[i++]; out.push(await fn(it)); }
  }));
  return out;
}

export async function workerTick({ budgetMs = 240000 } = {}) {
  const deadline = Date.now() + budgetMs;
  const counts = {};
  // Claim in small rounds so a slow call doesn't hold many jobs past the time budget.
  while (Date.now() < deadline - 60000) {
    const jobs = await claim(16);
    if (!jobs.length) break;
    const kinds = await pool(jobs, 8, runOne, deadline - 30000);
    kinds.forEach((k) => { counts[k] = (counts[k] || 0) + 1; });
    if (jobs.every((j) => j.status === 'submitted') && kinds.every((k) => k === 'running')) break;
  }
  const finished = await finaliseReady();
  return { counts, finished };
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
