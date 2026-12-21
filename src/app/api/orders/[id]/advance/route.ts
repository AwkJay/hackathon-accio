import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { advanceOrderStage } from '@/services/order.service';

export const runtime = 'nodejs';

// REQ:M2
// Demo fast-forward control obeying strict forward state transitions
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireAuth(req);
    const { id } = await context.params;
    const db = await getDb();
    const result = await advanceOrderStage(db, auth.user.id, id);
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
