import { RestaurantsBrowser, type RestaurantCard } from '@/components/restaurants-browser';
import type { NavUser } from '@/components/app-nav';
import { getDb } from '@/db/client';
import { getSessionCookieToken } from '@/lib/auth-guard';
import { getUserBySessionToken } from '@/services/auth.service';
import { defaultCatalogContext, searchRestaurants } from '@/services/catalog.service';

import { CUISINE_IMAGE_MAP } from '@/lib/cuisine-images';

export const dynamic = 'force-dynamic';

export default async function RestaurantsPage({
  searchParams,
}: {
  searchParams: Promise<{ cuisine?: string }>;
}) {
  const sp = await searchParams;
  const requestedCuisine =
    sp.cuisine && sp.cuisine in CUISINE_IMAGE_MAP ? sp.cuisine : '';
  let user: NavUser | null = null;
  let initialCity = 'Bengaluru';
  let initialRestaurants: RestaurantCard[] = [];

  try {
    const db = await getDb();
    const cookieToken = await getSessionCookieToken();
    const fullUser = cookieToken ? await getUserBySessionToken(db, cookieToken) : null;
    user = fullUser;
    initialCity = fullUser?.city ?? 'Bengaluru';

    const catalog = await searchRestaurants(
      db,
      {
        city: initialCity,
        cuisine: requestedCuisine || undefined,
        include_closed: true,
        safe_only: Boolean(fullUser),
        limit: 25,
        sort: 'rating',
      },
      fullUser
        ? {
            city: fullUser.city,
            lat: fullUser.lat,
            lng: fullUser.lng,
            diet: fullUser.diet,
            allergens: fullUser.allergens,
          }
        : defaultCatalogContext(initialCity),
    );
    initialRestaurants = catalog.restaurants;
  } catch {
    initialRestaurants = [];
  }

  return (
    <RestaurantsBrowser
      initialUser={user}
      initialRestaurants={initialRestaurants}
      initialCity={initialCity}
      initialCuisine={requestedCuisine}
    />
  );
}
