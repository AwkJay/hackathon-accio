import { NextResponse } from 'next/server';
import { DomainError } from '@/core/errors';
import { AddGroupItemSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { addGroupOrderItem } from '@/services/group.service';

export const runtime = 'nodejs';

// REQ:BONUS.GROUP
export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`group_add:${ip}`, { limit: 30, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        httpStatus: 429,
        message: 'Too many group item requests. Retry shortly.',
        details: { retry_after_ms: limit.resetMs },
      });
    }
    const { code } = await context.params;
    const body = AddGroupItemSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const group = await addGroupOrderItem(db, code, body);
    return NextResponse.json(group, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
