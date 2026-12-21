import { NextResponse } from 'next/server';
import { PlaceOrderInputSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { listOrders, placeOrder } from '@/services/order.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M2
// REQ:M3
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    const db = await getDb();
    const orders = await listOrders(db, auth.user.id);
    return NextResponse.json({ orders });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(req);
    const body = PlaceOrderInputSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const order = await placeOrder(db, auth.user, body, 'rest');
    return NextResponse.json(order, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
