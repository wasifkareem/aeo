export const metadata = { title: 'Sign in · AEO Snapshot' };

export default async function Login({ searchParams }) {
  const sp = await searchParams;
  return (
    <div className="login-shell">
      <form method="post" action="/api/login" className="login-card stack">
        <div className="stack-sm">
          <div className="row" style={{ gap: 10 }}>
            <span className="brand-mark" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M2 12.5L6 4L9.5 10L12 7L14 12.5H2Z" fill="currentColor" />
              </svg>
            </span>
            <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.02em' }}>AEO Snapshot</span>
          </div>
          <p className="muted small">AI visibility tracking across ChatGPT, Gemini, and Google AI Overviews.</p>
        </div>

        <label>
          Workspace password
          <input type="password" name="password" placeholder="Enter password" autoFocus required />
        </label>

        {sp?.wrong ? <div className="alert bad">Incorrect password. Please try again.</div> : null}

        <button type="submit" className="primary" style={{ width: '100%', padding: '11px 16px' }}>
          Sign in
        </button>
      </form>
    </div>
  );
}
