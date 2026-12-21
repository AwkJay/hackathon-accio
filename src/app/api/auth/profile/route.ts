import { NextResponse } from 'next/server';
import { ProfileUpdateSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { requireCookieAuth } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { updateUserProfile } from '@/services/auth.service';

export const runtime = 'nodejs';

// REQ:M1
// REQ:M5
// Cookie-only: Bearer/eval tokens cannot modify delivery address or dietary constraints!
export async function PATCH(req: Request) {
  try {
    const auth = await requireCookieAuth();
    const patch = ProfileUpdateSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const user = await updateUserProfile(db, auth.user.id, patch);
    return NextResponse.json({ user });
  } catch (err) {
    return handleRouteError(err);
  }
}
