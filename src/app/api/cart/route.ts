import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { clearCart, getCartDto } from '@/services/cart.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M2
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    const db = await getDb();
    const cart = await getCartDto(db, auth.user);
    return NextResponse.json(cart);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireAuth(req);
    const db = await getDb();
    await clearCart(db, auth.user.id);
    const cart = await getCartDto(db, auth.user);
    return NextResponse.json(cart);
  } catch (err) {
    return handleRouteError(err);
  }
}
