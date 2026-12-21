import { count } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDbContext } from '@/db/client';
import { dishes, restaurants } from '@/db/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M2
export async function GET() {
  try {
    const ctx = await getDbContext();
    const [restCount] = await ctx.db.select({ value: count() }).from(restaurants);
    const [dishCount] = await ctx.db.select({ value: count() }).from(dishes);
    return NextResponse.json({
      status: 'ok',
      db: 'ok',
      dialect: ctx.dialect,
      restaurants: restCount?.value ?? 0,
      dishes: dishCount?.value ?? 0,
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[health]', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { status: 'error', db: 'unavailable', version: '0.1.0' },
      { status: 503 },
    );
  }
}
