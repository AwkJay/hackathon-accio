import { NextResponse } from 'next/server';
import { normalizeAllergens } from '@/core/policy/normalize';
import { getDb } from '@/db/client';
import { getOptionalAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import {
  defaultCatalogContext,
  searchRestaurants,
} from '@/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseNum(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

// REQ:M2
export async function GET(req: Request) {
  try {
    const auth = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const cityParam = searchParams.get('city') ?? undefined;
    const excludeParam = searchParams.get('exclude_allergens');
    const extraAllergens = excludeParam
      ? normalizeAllergens(excludeParam.split(',').filter(Boolean))
      : [];
    // Security: NEVER let query param overwrite/remove authenticated user's profile allergens — always union!
    const userCtx = auth
      ? {
          city: auth.user.city,
          lat: auth.user.lat,
          lng: auth.user.lng,
          diet: auth.user.diet,
          allergens: Array.from(
            new Set([...normalizeAllergens(auth.user.allergens), ...extraAllergens]),
          ).sort(),
        }
      : {
          ...defaultCatalogContext(cityParam ?? 'Bengaluru'),
          allergens: extraAllergens,
        };

    const sortRaw = searchParams.get('sort');
    const sort =
      sortRaw === 'eta' || sortRaw === 'price' || sortRaw === 'distance'
        ? sortRaw
        : 'rating';

    const db = await getDb();
    const result = await searchRestaurants(
      db,
      {
        query: searchParams.get('query') ?? undefined,
        city: cityParam,
        cuisine: searchParams.get('cuisine') ?? undefined,
        veg_only: searchParams.get('veg_only') === 'true',
        jain_only: searchParams.get('jain_only') === 'true',
        min_spice: parseNum(searchParams.get('min_spice')),
        max_spice: parseNum(searchParams.get('max_spice')),
        max_price: parseNum(searchParams.get('max_price')),
        min_rating: parseNum(searchParams.get('min_rating')),
        max_eta_minutes: parseNum(searchParams.get('max_eta')),
        include_closed: searchParams.get('open_only') !== 'true' && searchParams.get('include_closed') === 'true',
        safe_only: searchParams.get('safe_only') !== 'false',
        sort,
        limit: Math.min(50, Math.max(1, Math.floor(parseNum(searchParams.get('limit')) ?? 25))),
        offset: Math.max(0, Math.floor(parseNum(searchParams.get('offset')) ?? 0)),
      },
      userCtx,
    );
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
