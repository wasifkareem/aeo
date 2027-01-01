'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const COUNTRIES = [
  ['IN', 'India (IN)'],
  ['US', 'United States (US)'],
  ['GB', 'United Kingdom (GB)'],
  ['AE', 'United Arab Emirates (AE)'],
  ['SG', 'Singapore (SG)'],
  ['AU', 'Australia (AU)'],
  ['CA', 'Canada (CA)'],
];

export default function NewAuditForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const f = new FormData(e.currentTarget);
    const res = await fetch('/api/audits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: f.get('url'),
        country: f.get('country'),
        competitors: f.get('competitors'),
        samples: f.get('samples'),
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      setError(j.error || 'Something went wrong');
      return;
    }
    router.push(`/audits/${j.id}`);
  }

  return (
    <form onSubmit={submit} className="card stack">
      <div className="spread">
        <div>
          <h2>New visibility audit</h2>
          <p className="small subtle" style={{ marginTop: 2 }}>
            Reads the site, checks AI crawler readiness, and drafts buyer questions &amp; competitors with Gemini.
          </p>
        </div>
        <div className="row-tight">
          <span className="engine-chip">ChatGPT</span>
          <span className="engine-chip">Gemini</span>
          <span className="engine-chip">Google AIO</span>
        </div>
      </div>

      <div className="form-grid">
        <label>
          Website domain or URL
          <input name="url" placeholder="e.g. drdroid.io" required />
        </label>
        <label>
          Target market
          <select name="country" defaultValue="US">
            {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </label>
        <label>
          Samples per question
          <select name="samples" defaultValue="1">
            <option value="1">1 sample (fastest, free-tier friendly)</option>
            <option value="2">2 samples (balanced)</option>
            <option value="3">3 samples (tightest confidence)</option>
          </select>
        </label>
      </div>

      <label>
        Known competitors <span className="subtle">(optional, comma-separated)</span>
        <input name="competitors" placeholder="Leave blank and Gemini will detect the top five" />
      </label>

      <div className="spread" style={{ paddingTop: 2 }}>
        <span className="xs subtle">You can review and edit every question before running any captures.</span>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? <><span className="spinner" />Drafting audit…</> : 'Draft audit →'}
        </button>
      </div>

      {error ? <div className="alert bad">{error}</div> : null}
    </form>
  );
}
