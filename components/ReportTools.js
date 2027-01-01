'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function ReportTools({ id, shareToken }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');

  async function copyShare() {
    const shareUrl = `${window.location.origin}/r/${shareToken}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setMsg('Share link copied');
      setTimeout(() => { setCopied(false); setMsg(''); }, 2800);
    } catch {
      setMsg(shareUrl);
    }
  }

  async function rebuild() {
    setBusy(true);
    setMsg('');
    const res = await fetch(`/api/audits/${id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'rebuild' }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) setMsg(j.error || 'Could not rebuild');
    else router.refresh();
  }

  return (
    <div className="report-toolbar noprint">
      <a href="/" className="button ghost sm">← All audits</a>
      <div className="row-tight">
        {msg ? <span className="xs" style={{ color: copied ? 'var(--good)' : 'var(--ink-2)', fontWeight: 550, marginRight: 6 }}>{msg}</span> : null}
        <button className="secondary sm" onClick={copyShare}>
          {copied ? '✓ Copied link' : 'Share link'}
        </button>
        <button className="secondary sm" onClick={() => window.print()}>Save as PDF</button>
        <button className="secondary sm" disabled={busy} onClick={rebuild}>
          {busy ? 'Rebuilding…' : 'Rebuild'}
        </button>
      </div>
    </div>
  );
}
