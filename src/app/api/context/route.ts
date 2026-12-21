import { NextResponse } from 'next/server';
import { getCityContext } from '@/services/context.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:BONUS.CONTEXT
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const city = searchParams.get('city') || 'Bengaluru';
  const ctx = await getCityContext(city);
  return NextResponse.json(ctx);
}
