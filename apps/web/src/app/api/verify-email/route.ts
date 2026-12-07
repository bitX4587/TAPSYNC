import { NextResponse } from 'next/server';

const API_URL = (process.env['TAPSYNC_API_URL'] || 'http://localhost:3001').replace(/\/+$/, '');

export async function POST(request: Request) {
  const formData = await request.formData();
  const token = formData.get('token');

  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return redirect(request, 'invalid');
  }

  try {
    const response = await fetch(`${API_URL}/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      cache: 'no-store',
    });

    if (response.ok) {
      return redirect(request, 'verified');
    }

    return redirect(request, response.status === 400 ? 'invalid' : 'unavailable');
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : 'Unknown network error';
    console.error(`Email verification API request failed: ${reason}`);
    return redirect(request, 'unavailable');
  }
}

function redirect(request: Request, status: string): NextResponse {
  const url = new URL('/verify-email', request.url);
  url.searchParams.set('status', status);
  return NextResponse.redirect(url, 303);
}
