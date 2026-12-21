import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { restaurants } from '@/db/schema';
import { getDb } from '@/db/client';
import { getOptionalAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import {
  defaultCatalogContext,
  getRestaurantMenu,
} from '@/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseNum(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

// REQ:M2
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await getOptionalAuth(req);
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const db = await getDb();
    let userCtx;
    if (auth) {
      userCtx = {
        city: auth.user.city,
        lat: auth.user.lat,
        lng: auth.user.lng,
        diet: auth.user.diet,
        allergens: auth.user.allergens,
      };
    } else {
      const [restCity] = await db
        .select({ city: restaurants.city })
        .from(restaurants)
        .where(eq(restaurants.id, id.trim()))
        .limit(1);
      userCtx = defaultCatalogContext(restCity?.city ?? 'Bengaluru');
    }

    const result = await getRestaurantMenu(
      db,
      {
        restaurant_id: id,
        query: searchParams.get('query') ?? undefined,
        safe_only: searchParams.get('safe_only') === 'true',
        max_price: parseNum(searchParams.get('max_price')),
        min_spice: parseNum(searchParams.get('min_spice')),
        max_spice: parseNum(searchParams.get('max_spice')),
        limit: parseNum(searchParams.get('limit')) ?? 50,
      },
      userCtx,
    );
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
