import { NextResponse } from 'next/server';
import { AddToCartInputSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { addToCart } from '@/services/cart.service';

export const runtime = 'nodejs';

// REQ:M2
// REQ:M5
export async function POST(req: Request) {
  try {
    const auth = await requireAuth(req);
    const body = AddToCartInputSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const result = await addToCart(db, auth.user, body, 'rest');
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
