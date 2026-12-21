import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { clearSessionCookie, getSessionCookieToken } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { logoutSession } from '@/services/auth.service';

export const runtime = 'nodejs';

// REQ:M1
export async function POST() {
  try {
    const token = await getSessionCookieToken();
    if (token) {
      const db = await getDb();
      await logoutSession(db, token);
    }
    const res = NextResponse.json({ ok: true });
    clearSessionCookie(res);
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
