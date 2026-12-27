'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function ReportTools({ id, shareToken }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/r/${shareToken}` : `/r/${shareToken}`;
  async function rebuild() {
    setBusy(true); setMsg('');
    const res = await fetch(`/api/audits/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'rebuild' }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) setMsg(j.error || 'Could not rebuild'); else router.refresh();
  }
  return (
    <div className="row noprint" style={{ marginBottom: 14 }}>
      <button className="secondary" onClick={() => window.print()}>Save as PDF</button>
      <button className="secondary" onClick={() => { navigator.clipboard?.writeText(shareUrl); setMsg('Share link copied. Anyone with it can read this report.'); }}>Copy share link</button>
      <button className="secondary" disabled={busy} onClick={rebuild}>{busy ? 'Rebuilding…' : 'Rebuild report'}</button>
      {msg ? <span className="small muted">{msg}</span> : null}
    </div>
  );
}
