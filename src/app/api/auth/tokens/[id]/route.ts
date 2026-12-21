import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { requireCookieAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { revokeApiToken } from '@/services/auth.service';

export const runtime = 'nodejs';

// REQ:M3
export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireCookieAuth();
    const { id } = await context.params;
    const db = await getDb();
    const revoked = await revokeApiToken(db, auth.user.id, id);
    return NextResponse.json(revoked);
  } catch (err) {
    return handleRouteError(err);
  }
}
