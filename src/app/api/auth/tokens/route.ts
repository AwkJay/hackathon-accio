import { NextResponse } from 'next/server';
import { CreateApiTokenSchema } from '@/core/schemas';
import { getDb } from '@/db/client';
import { requireCookieAuth } from '@/lib/auth-guard';
import { handleRouteError, readJsonBody } from '@/lib/http';
import {
  createPersonalApiToken,
  listUserApiTokens,
} from '@/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M1
// REQ:M3
export async function GET() {
  try {
    const auth = await requireCookieAuth();
    const db = await getDb();
    const tokens = await listUserApiTokens(db, auth.user.id);
    return NextResponse.json({ tokens });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireCookieAuth();
    const body = CreateApiTokenSchema.parse(await readJsonBody(req));
    const db = await getDb();
    const created = await createPersonalApiToken(
      db,
      auth.user.id,
      body.label,
      body.expires_in_days,
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
