import { NextResponse } from 'next/server';
import { DomainError } from '@/core/errors';
import { SignupSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { setSessionCookie } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { signupUser } from '@/services/auth.service';

export const runtime = 'nodejs';

// REQ:M1
export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`auth_signup:${ip}`, { limit: 10, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        httpStatus: 429,
        message: 'Too many signup attempts. Please wait a minute.',
        details: { retry_after_ms: limit.resetMs },
      });
    }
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
