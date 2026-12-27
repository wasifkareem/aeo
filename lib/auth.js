// Login is one shared password (APP_PASSWORD). The cookie holds a hash, never the password.
export const COOKIE = 'snap_auth';

export async function authToken() {
  const data = new TextEncoder().encode(`${process.env.APP_PASSWORD || ''}:${process.env.WORKER_SECRET || ''}:aeo-snapshot`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Buffer.from(digest).toString('hex');
}

export async function isAuthed(cookieValue) {
  if (!process.env.APP_PASSWORD || !cookieValue) return false;
  return cookieValue === (await authToken());
}

export function workerAuthed(req) {
  const s = process.env.WORKER_SECRET;
  return Boolean(s) && req.headers.get('x-worker-secret') === s;
}
