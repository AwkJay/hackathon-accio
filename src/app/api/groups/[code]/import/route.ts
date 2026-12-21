import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { importGroupToHostCart } from '@/services/group.service';

export const runtime = 'nodejs';

// REQ:BONUS.GROUP
export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const auth = await requireAuth(req);
    const { code } = await context.params;
    const db = await getDb();
    const res = await importGroupToHostCart(db, code, auth.user);
    return NextResponse.json(res);
  } catch (err) {
    return handleRouteError(err);
  }
}
