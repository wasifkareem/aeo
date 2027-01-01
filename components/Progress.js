'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import SiteLogo from './SiteLogo.js';

const LABEL = { chatgpt: 'ChatGPT', gemini: 'Gemini', perplexity: 'Perplexity', aio: 'Google AI Overviews' };

export default function Progress({ id, name, domain, logo }) {
  const router = useRouter();
  const [p, setP] = useState(null);

  useEffect(() => {
    let stop = false;
    async function tick() {
      const res = await fetch(`/api/audits/${id}/progress`, { cache: 'no-store' });
      const j = await res.json().catch(() => null);
      if (stop || !j) return;
      setP(j);
      if (j.status === 'ready' || j.status === 'failed') {
        router.refresh();
        return;
      }
      setTimeout(tick, 15000);
    }
    tick();
    return () => { stop = true; };
  }, [id, router]);

  const total = p?.engines?.reduce((s, e) => s + e.total, 0) || 0;
  const ok = p?.engines?.reduce((s, e) => s + e.ok, 0) || 0;
  const failed = p?.engines?.reduce((s, e) => s + e.failed, 0) || 0;
  const done = ok + failed;
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="stack-lg" style={{ maxWidth: 720, margin: '24px auto 0' }}>
      <div className="stack-sm">
        <div className="row" style={{ gap: 12 }}>
          <SiteLogo name={name} domain={domain} logo={logo} size="lg" />
          <div className="row" style={{ gap: 10 }}>
            <h1>{name}</h1>
            <span className="pill info">
              <span className="dot pulse" />
              {p?.status === 'analysing' ? 'Generating report' : 'Collecting answers'}
            </span>
          </div>
        </div>
        <p className="muted">
          {p?.status === 'analysing'
            ? 'All answers are in. Gemini is synthesizing findings and writing the action plan…'
            : 'Polling ChatGPT, Gemini, and Google AI Overviews in the background. You can safely close this page.'}
        </p>
      </div>

      <div className="card stack">
        <div className="spread">
          <div>
            <div className="xs subtle" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Overall progress
            </div>
            <div className="mono" style={{ fontSize: 28, fontWeight: 700, marginTop: 2 }}>
              {pct}% <span className="small subtle" style={{ fontWeight: 500 }}>({done}/{total})</span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="xs subtle">Estimated cost</div>
            <div className="mono" style={{ fontSize: 16, fontWeight: 600 }}>${p?.estCost?.toFixed(2) ?? '…'}</div>
          </div>
        </div>

        <div className="bar lg">
          <span style={{ width: `${pct}%`, background: 'var(--brand)' }} />
        </div>

        <div style={{ paddingTop: 6 }}>
          {(p?.engines || []).map((e) => {
            const epct = e.total ? ((e.ok + e.failed) / e.total) * 100 : 0;
            return (
              <div className="progress-row" key={e.engine}>
                <span style={{ fontWeight: 550 }}>{LABEL[e.engine] || e.engine}</span>
                <div className="bar">
                  <span style={{ width: `${epct}%`, background: e.failed && !e.ok ? 'var(--bad)' : 'var(--brand)' }} />
                </div>
                <span className="xs mono muted" style={{ textAlign: 'right' }}>
                  {e.ok + e.failed}/{e.total}{e.failed ? ` (${e.failed} err)` : ''}
                </span>
              </div>
            );
          })}
        </div>

        {p?.note ? <div className="alert warn">{p.note}</div> : null}
        {p?.error ? <div className="alert bad">{p.error}</div> : null}
      </div>

      <div className="row">
        <a href="/" className="button secondary sm">← All audits</a>
      </div>
    </div>
  );
}
