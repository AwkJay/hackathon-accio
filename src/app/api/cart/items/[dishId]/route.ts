import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { removeFromCart, updateCartItem } from '@/services/cart.service';

export const runtime = 'nodejs';

const PatchQtySchema = z.object({
  quantity: z.number().int().min(0).max(50),
});

// REQ:M2
export async function PATCH(
  req: Request,
  context: { params: Promise<{ dishId: string }> },
) {
  try {
    const auth = await requireAuth(req);
    const { dishId } = await context.params;
    const { quantity } = PatchQtySchema.parse(await readJsonBody(req));
    const db = await getDb();
    const cart = await updateCartItem(db, auth.user, dishId, quantity, 'rest');
    return NextResponse.json({ cart });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ dishId: string }> },
) {
  try {
    const auth = await requireAuth(req);
    const { dishId } = await context.params;
    const db = await getDb();
    const cart = await removeFromCart(db, auth.user, dishId, 'rest');
    return NextResponse.json({ cart });
  } catch (err) {
    return handleRouteError(err);
  }
}
