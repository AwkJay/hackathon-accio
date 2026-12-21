import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { CreateGroupOrderSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { groupOrders } from '@/db/schema';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { createGroupOrder } from '@/services/group.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:BONUS.GROUP
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    const db = await getDb();
    const rows = await db
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.hostUserId, auth.user.id))
      .orderBy(desc(groupOrders.createdAt))
      .limit(20);
    return NextResponse.json({ groups: rows });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(req);
    const body = CreateGroupOrderSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const group = await createGroupOrder(db, auth.user, body);
    return NextResponse.json(group, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
