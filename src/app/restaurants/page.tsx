import { RestaurantsBrowser } from '@/components/restaurants-browser';
import { getDb } from '@/db/client';
import { getSessionCookieToken } from '@/lib/auth-guard';
import { getUserBySessionToken } from '@/services/auth.service';
import { defaultCatalogContext, searchRestaurants } from '@/services/catalog.service';

export const dynamic = 'force-dynamic';

export default async function RestaurantsPage() {
  const db = await getDb();
  const cookieToken = await getSessionCookieToken();
  const user = cookieToken ? await getUserBySessionToken(db, cookieToken) : null;
  const initialCity = user?.city ?? 'Bengaluru';

  const catalog = await searchRestaurants(
    db,
    {
      city: initialCity,
      include_closed: true,
      safe_only: Boolean(user),
      limit: 25,
      sort: 'rating',
    },
    user
      ? {
          city: user.city,
          lat: user.lat,
          lng: user.lng,
          diet: user.diet,
          allergens: user.allergens,
        }
      : defaultCatalogContext(initialCity),
  );

  return (
    <RestaurantsBrowser
      initialUser={user}
      initialRestaurants={catalog.restaurants}
      initialCity={initialCity}
    />
  );
}
