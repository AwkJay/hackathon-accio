import { NextResponse } from 'next/server';
import { SignupSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { setSessionCookie } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { signupUser } from '@/services/auth.service';

export const runtime = 'nodejs';

// REQ:M1
export async function POST(req: Request) {
  try {
    const body = SignupSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const { user, session } = await signupUser(db, body);
    const res = NextResponse.json({ user }, { status: 201 });
    setSessionCookie(res, session.token, session.expiresAt);
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
