import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { getOrderById } from '@/services/order.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M2
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireAuth(req);
    const { id } = await context.params;
    const db = await getDb();
    const order = await getOrderById(db, auth.user.id, id);
    return NextResponse.json(order);
  } catch (err) {
    return handleRouteError(err);
  }
}
