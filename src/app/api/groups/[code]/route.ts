import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { handleRouteError } from '@/lib/http';
import { getGroupOrderByCode } from '@/services/group.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:BONUS.GROUP
export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await context.params;
    const db = await getDb();
    const group = await getGroupOrderByCode(db, code);
    return NextResponse.json(group);
  } catch (err) {
    return handleRouteError(err);
  }
}
