import { NextResponse } from 'next/server';
import { z } from 'zod';
import { DomainError } from '@/core/errors';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { cancelOrder } from '@/services/order.service';

export const runtime = 'nodejs';

const CancelBodySchema = z.object({ reason: z.string().trim().max(240).optional() });

// REQ:M2
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireAuth(req);
    const { id } = await context.params;
    let reason: string | undefined;
    const rawBody = await req.text();
    if (rawBody.trim().length > 0) {
      let json: unknown;
      try {
        json = JSON.parse(rawBody);
      } catch {
        throw new DomainError({
          code: 'VALIDATION_ERROR',
          httpStatus: 400,
          message: 'Request body must be valid JSON.',
        });
      }
      reason = CancelBodySchema.parse(json).reason;
    }
    const db = await getDb();
    const result = await cancelOrder(db, auth.user.id, id, reason, 'rest');
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
