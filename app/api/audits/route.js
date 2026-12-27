import { NextResponse } from 'next/server';
import { db } from '../../../lib/db.js';
import { readSite } from '../../../lib/site.js';
import { draftAudit } from '../../../lib/llm.js';
import { normaliseUrl } from '../../../lib/util.js';

export const maxDuration = 180;

// Step 1: read the website and draft brand, competitors, questions and searches.
export async function POST(req) {
  try {
    const body = await req.json();
    const url = normaliseUrl(String(body.url || ''));
    const country = String(body.country || 'IN').toUpperCase().slice(0, 2);
    const samples = Math.min(3, Math.max(1, Number(body.samples) || 2));
    const site = await readSite(url);
    const draft = await draftAudit({ siteText: site.siteText, url: site.url, country, competitorsHint: String(body.competitors || '').slice(0, 500) });
    const sql = db();
    const [row] = await sql`
      insert into snap.audits (url, domain, country, samples, brand, competitors, questions, keywords, site)
      values (${site.url}, ${site.domain}, ${country}, ${samples}, ${sql.json(draft.brand)}, ${sql.json(draft.competitors)},
              ${sql.json(draft.questions)}, ${sql.json(draft.keywords)}, ${sql.json(site.checks)})
      returning id`;
    return NextResponse.json({ id: row.id });
  } catch (e) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 400 });
  }
}
