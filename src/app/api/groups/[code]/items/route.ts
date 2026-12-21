import { NextResponse } from 'next/server';
import { AddGroupItemSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { addGroupOrderItem } from '@/services/group.service';

export const runtime = 'nodejs';

// REQ:BONUS.GROUP
export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await context.params;
    const body = AddGroupItemSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const group = await addGroupOrderItem(db, code, body);
    return NextResponse.json(group, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
