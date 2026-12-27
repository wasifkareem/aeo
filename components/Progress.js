'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const LABEL = { chatgpt: 'ChatGPT', gemini: 'Gemini', perplexity: 'Perplexity', aio: 'Google AI Overviews' };

export default function Progress({ id, name }) {
  const router = useRouter();
  const [p, setP] = useState(null);
  useEffect(() => {
    let stop = false;
    async function tick() {
      const res = await fetch(`/api/audits/${id}/progress`, { cache: 'no-store' });
      const j = await res.json().catch(() => null);
      if (stop || !j) return;
      setP(j);
      if (j.status === 'ready' || j.status === 'failed') { router.refresh(); return; }
      setTimeout(tick, 15000);
    }
    tick();
    return () => { stop = true; };
  }, [id, router]);
  const total = p?.engines?.reduce((s, e) => s + e.total, 0) || 0;
  const done = p?.engines?.reduce((s, e) => s + e.ok + e.failed, 0) || 0;
  return (
    <div className="stack">
      <h1>{name}</h1>
      <p className="muted">{p?.status === 'analysing' ? 'All answers are in. Writing the report…' : 'Collecting answers from the assistants. This takes 10 to 30 minutes; you can close this page and come back.'}</p>
      <div className="card">
        {(p?.engines || []).map((e) => (
          <div className="progress-row" key={e.engine}>
            <span>{LABEL[e.engine] || e.engine}</span>
            <div className="bar"><span style={{ width: `${e.total ? ((e.ok + e.failed) / e.total) * 100 : 0}%`, background: 'var(--brand)' }} /></div>
            <span className="small muted">{e.ok + e.failed} of {e.total}{e.failed ? ` (${e.failed} failed)` : ''}</span>
          </div>
        ))}
        <p className="small muted">{done} of {total} answers. Estimated cost ${p?.estCost?.toFixed(2) ?? '…'}.</p>
        {p?.note ? <p className="small error">{p.note}</p> : null}
      </div>
    </div>
  );
}
