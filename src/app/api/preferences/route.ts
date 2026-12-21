import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { getUserPreferences } from '@/services/preferences.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:G2
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    const db = await getDb();
    const prefs = await getUserPreferences(db, auth.user.id);
    return NextResponse.json(prefs);
  } catch (err) {
    return handleRouteError(err);
  }
}
