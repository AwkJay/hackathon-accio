import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { getAuditDashboard } from '@/services/audit.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M5
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    const db = await getDb();
    const dashboard = await getAuditDashboard(db, auth.user.id);
    return NextResponse.json(dashboard);
  } catch (err) {
    return handleRouteError(err);
  }
}
