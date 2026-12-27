'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const COUNTRIES = [['IN', 'India'], ['US', 'United States'], ['GB', 'United Kingdom'], ['AE', 'United Arab Emirates'], ['SG', 'Singapore'], ['AU', 'Australia'], ['CA', 'Canada']];

export default function NewAuditForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const f = new FormData(e.currentTarget);
    const res = await fetch('/api/audits', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: f.get('url'), country: f.get('country'), competitors: f.get('competitors'), samples: f.get('samples') }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setBusy(false); setError(j.error || 'Something went wrong'); return; }
    router.push(`/audits/${j.id}`);
  }
  return (
    <form onSubmit={submit} className="card stack">
      <h3>New audit</h3>
      <div className="grid2">
        <label>Website<input name="url" placeholder="example.com" required /></label>
        <label>Buyers in<select name="country" defaultValue="IN">{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
      </div>
      <label>Competitors (optional, comma-separated)<input name="competitors" placeholder="Leave empty and the app picks five" /></label>
      <label>Answers per question<select name="samples" defaultValue="2"><option value="1">1 (cheapest, rougher)</option><option value="2">2 (default)</option><option value="3">3 (steadier)</option></select></label>
      <div className="row"><button disabled={busy}>{busy ? 'Reading the website and drafting… (up to a minute)' : 'Draft the audit'}</button>
        {error ? <span className="error">{error}</span> : null}</div>
    </form>
  );
}
