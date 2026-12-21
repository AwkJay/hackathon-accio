import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { previewOrder } from '@/services/order.service';

export const runtime = 'nodejs';

// REQ:M3
// REQ:M5
export async function POST(req: Request) {
  try {
    const auth = await requireAuth(req);
    const db = await getDb();
    const preview = await previewOrder(db, auth.user, 'rest');
    return NextResponse.json(preview);
  } catch (err) {
    return handleRouteError(err);
  }
}
