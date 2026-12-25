import { NextResponse } from 'next/server';
import { DomainError } from '@/core/errors';
import { EvalTokenRequestSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { setSessionCookie } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { createGuestUser } from '@/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M1
// Frictionless isolated guest trial (auto-cleaned after 48h, no unused MCP token)
export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`auth_guest:${ip}`, {
      limit: 30,
      windowMs: 60_000,
    });
    if (!limit.allowed) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        httpStatus: 429,
        message: 'Too many guest sessions created. Please wait a minute.',
        details: { retry_after_ms: limit.resetMs },
      });
    }

    const body = EvalTokenRequestSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const { user, session } = await createGuestUser(db, body);

    const res = NextResponse.json({ user, is_guest: true }, { status: 201 });
    setSessionCookie(res, session.token, session.expiresAt);
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
