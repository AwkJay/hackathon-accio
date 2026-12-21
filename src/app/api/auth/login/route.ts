import { NextResponse } from 'next/server';
import { DomainError } from '@/core/errors';
import { LoginSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { setSessionCookie } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { loginUser } from '@/services/auth.service';

export const runtime = 'nodejs';

// REQ:M1
export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`auth_login:${ip}`, { limit: 20, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        httpStatus: 429,
        message: 'Too many login attempts. Please wait a minute.',
        details: { retry_after_ms: limit.resetMs },
      });
    }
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
