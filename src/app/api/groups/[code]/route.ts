import { NextResponse } from 'next/server';
import { DomainError } from '@/core/errors';
import { getDb } from '@/db/client';
import { handleRouteError } from '@/lib/http';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { getGroupOrderByCode } from '@/services/group.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:BONUS.GROUP
export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`group_get:${ip}`, { limit: 60, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        httpStatus: 429,
        message: 'Too many group lookup requests. Retry shortly.',
        details: { retry_after_ms: limit.resetMs },
      });
    }
    const { code } = await context.params;
    const db = await getDb();
    const group = await getGroupOrderByCode(db, code);
    return NextResponse.json(group);
  } catch (err) {
    return handleRouteError(err);
  }
}
