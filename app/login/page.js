export const metadata = { title: 'Sign in · AEO Snapshot' };

export default async function Login({ searchParams }) {
  const sp = await searchParams;
  return (
    <main className="narrow">
      <h1>AEO Snapshot</h1>
      <form method="post" action="/api/login" className="card stack">
        <label>Password<input type="password" name="password" autoFocus required /></label>
        {sp?.wrong ? <p className="error">Wrong password.</p> : null}
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}
