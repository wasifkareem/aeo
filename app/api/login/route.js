import { NextResponse } from 'next/server';
import { COOKIE, authToken } from '../../../lib/auth.js';

export async function POST(req) {
  const form = await req.formData();
  const ok = process.env.APP_PASSWORD && form.get('password') === process.env.APP_PASSWORD;
  const res = NextResponse.redirect(new URL(ok ? '/' : '/login?wrong=1', req.url), 303);
  const isHttps = req.headers.get('x-forwarded-proto') === 'https' || req.url.startsWith('https://');
  if (ok) res.cookies.set(COOKIE, await authToken(), { httpOnly: true, secure: isHttps, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
  return res;
}
