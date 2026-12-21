import { NextResponse } from 'next/server';
import { LoginSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { setSessionCookie } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { loginUser } from '@/services/auth.service';

export const runtime = 'nodejs';

// REQ:M1
export async function POST(req: Request) {
  try {
    const body = LoginSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const { user, session } = await loginUser(db, body);
    const res = NextResponse.json({ user });
    setSessionCookie(res, session.token, session.expiresAt);
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
