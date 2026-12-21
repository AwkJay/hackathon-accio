import { NextResponse } from 'next/server';
import { DomainError } from '@/core/errors';
import { EvalTokenRequestSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { createEvalToken } from '@/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M1
// REQ:M3
// Required judge contract: POST /api/eval/token
export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`eval_token:${ip}`, {
      limit: 60,
      windowMs: 60_000,
    });
    if (!limit.allowed) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        httpStatus: 429,
        message: 'Too many eval token requests. Retry shortly.',
        details: { retry_after_ms: limit.resetMs },
      });
    }

    const body = EvalTokenRequestSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const result = await createEvalToken(db, body);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
