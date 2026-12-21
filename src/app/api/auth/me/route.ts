import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M1
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    return NextResponse.json({ user: auth.user, via: auth.via });
  } catch (err) {
    return handleRouteError(err);
  }
}
