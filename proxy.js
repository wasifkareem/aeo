import { NextResponse } from 'next/server';
import { COOKIE, isAuthed } from './lib/auth.js';

// Everything needs the login except the login itself, shared reports and the scheduler's worker call
// (which checks its own secret).
export async function proxy(request) {
  const { pathname } = request.nextUrl;
  if (pathname === '/login' || pathname === '/api/login' || pathname.startsWith('/r/') || pathname === '/api/worker') return NextResponse.next();
  if (await isAuthed(request.cookies.get(COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'] };
