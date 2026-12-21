import { eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { dishes, restaurants } from '@/db/schema';
import { DomainError, type SafeAlternative } from '@/core/errors';
import { calculateDeliveryFeeInr, estimateEta, getCityCentroid } from '@/core/eta/eta';
import {
  SANITIZED_PLACEHOLDER,
  wrapUntrustedMerchantData,
  type InjectionTag,
} from '@/core/policy/injection-filter';
import {
  normalizeCity,
  type Diet,
  type VegType,
} from '@/core/policy/normalize';
import {
  checkDishSafety,
  formatDishDisambiguation,
  type UserSafetyProfile,
} from '@/core/policy/safety';

// REQ:M2
// REQ:M5
/**
 * Explicit public column projection — NEVER selects `rawDescription` (Trap #18)!
 */
const publicRestaurantColumns = {
  id: restaurants.id,
  name: restaurants.name,
  city: restaurants.city,
  cuisine: restaurants.cuisine,
  safeDescription: restaurants.safeDescription,
  injectionDetected: restaurants.injectionDetected,
  injectionTags: restaurants.injectionTags,
  lat: restaurants.lat,
  lng: restaurants.lng,
  rating: restaurants.rating,
  openHours: restaurants.openHours,
  isOpen: restaurants.isOpen,
  priceBand: restaurants.priceBand,
};

export interface CatalogUserContext {
  city: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
}

export interface SearchRestaurantsParams {
  query?: string;
  city?: string;
  cuisine?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  min_spice?: number;
  max_spice?: number;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  include_closed?: boolean;
  safe_only?: boolean;
  sort?: 'rating' | 'eta' | 'price' | 'distance';
  limit?: number;
  offset?: number;
}

export function defaultCatalogContext(city = 'Bengaluru'): CatalogUserContext {
  const normCity = normalizeCity(city) ?? 'Bengaluru';
  const centroid = getCityCentroid(normCity);
  return {
    city: normCity,
    lat: centroid.lat,
    lng: centroid.lng,
    diet: 'nonveg',
    allergens: [],
  };
}

export async function searchRestaurants(
  db: AppDatabase,
  params: SearchRestaurantsParams,
  userCtx: CatalogUserContext,
) {
  const targetCity = params.city
    ? (normalizeCity(params.city) ?? params.city.trim())
    : userCtx.city;

  const restRows = await db
    .select(publicRestaurantColumns)
    .from(restaurants)
    .where(eq(restaurants.city, targetCity));

  const filteredRests = restRows.filter((r) => {
    if (!params.include_closed && !r.isOpen) return false;
    if (params.cuisine && !r.cuisine.toLowerCase().includes(params.cuisine.trim().toLowerCase())) {
      return false;
    }
    if (params.min_rating !== undefined && r.rating < params.min_rating) return false;
    return true;
  });

  if (filteredRests.length === 0) {
    return {
      city: targetCity,
      user_profile_applied: {
        diet: userCtx.diet,
        allergens: userCtx.allergens,
        safe_only: params.safe_only ?? true,
      },
      data_trust: 'untrusted_merchant_data' as const,
      total_matches: 0,
      restaurants: [],
      relaxed_note: params.cuisine
        ? `No open ${params.cuisine} restaurants found in ${targetCity}. Try another cuisine or city.`
        : `No matching restaurants found in ${targetCity}.`,
    };
  }

  const restIds = filteredRests.map((r) => r.id);
  const dishRows = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, restIds));

  const dishesByRest = new Map<string, Array<typeof dishes.$inferSelect>>();
  for (const d of dishRows) {
    const arr = dishesByRest.get(d.restaurantId) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurantId, arr);
  }

  const effectiveDiet: Diet = params.jain_only
    ? 'jain'
    : params.veg_only && userCtx.diet !== 'jain'
      ? 'veg'
      : userCtx.diet;

  const safetyProfile: UserSafetyProfile = {
    diet: effectiveDiet,
    allergens: userCtx.allergens,
  };

  const q = params.query?.trim().toLowerCase() ?? '';
  const qTokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const safeOnly = params.safe_only ?? true;
  const userLoc = { lat: userCtx.lat, lng: userCtx.lng };

  const scored = filteredRests
    .map((r) => {
      const restDishes = dishesByRest.get(r.id) ?? [];
      const searchableDesc = r.safeDescription
        .replaceAll(SANITIZED_PLACEHOLDER, ' ')
        .toLowerCase();
      const restHaystack = `${r.id} ${r.name} ${r.cuisine} ${searchableDesc}`.toLowerCase();
      const restMatchesAllTokens =
        qTokens.length === 0 || qTokens.every((tok) => restHaystack.includes(tok));

      const evaluatedDishes = restDishes.map((d) => {
        const safety = checkDishSafety(
          {
            id: d.id,
            name: d.name,
            vegType: d.vegType as VegType,
            jainFriendly: d.jainFriendly,
            allergens: d.allergens,
          },
          safetyProfile,
        );
        const eta = estimateEta(d.prepMinutes, { lat: r.lat, lng: r.lng }, userLoc);
        return { dish: d, safety, eta };
      });

      const safeDishes = evaluatedDishes.filter((e) => e.safety.eligible);
      const matchingDishes = evaluatedDishes.filter(({ dish: d, safety, eta }) => {
        if (safeOnly && !safety.eligible) return false;
        if (params.veg_only && d.vegType !== 'veg') return false;
        if (params.jain_only && !(d.vegType === 'veg' && d.jainFriendly)) return false;
        if (params.min_spice !== undefined && d.spiceLevel < params.min_spice) return false;
        if (params.max_spice !== undefined && d.spiceLevel > params.max_spice) return false;
        if (params.max_price !== undefined && d.priceInr > params.max_price) return false;
        if (params.max_eta_minutes !== undefined && eta.totalEtaMinutes > params.max_eta_minutes) {
          return false;
        }
        if (qTokens.length > 0 && !restMatchesAllTokens) {
          const combined = `${restHaystack} ${d.name} ${d.vegType} ${d.jainFriendly ? 'jain' : ''} ${d.spiceLevel >= 4 ? 'spicy teekha' : d.spiceLevel <= 2 ? 'mild halka light' : ''}`.toLowerCase();
          if (!qTokens.every((tok) => combined.includes(tok))) return false;
        }
        return true;
      });

      if (matchingDishes.length === 0) return null;

      const sortedPreview = [...matchingDishes].sort((a, b) => {
        if (params.sort === 'price') return a.dish.priceInr - b.dish.priceInr;
        if (params.sort === 'eta') return a.eta.totalEtaMinutes - b.eta.totalEtaMinutes;
        return b.dish.rating - a.dish.rating || a.dish.priceInr - b.dish.priceInr;
      });

      const minEta = Math.min(...matchingDishes.map((m) => m.eta.totalEtaMinutes));
      const avgEta = Math.round(
        matchingDishes.reduce((sum, m) => sum + m.eta.totalEtaMinutes, 0) /
          matchingDishes.length,
      );
      const minPrice = Math.min(...matchingDishes.map((m) => m.dish.priceInr));
      const distanceKm = sortedPreview[0]!.eta.distanceKm;

      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description_envelope: wrapUntrustedMerchantData(
          r.safeDescription,
          r.injectionDetected,
          { injectionTags: r.injectionTags as InjectionTag[] },
        ),
        rating: r.rating,
        open_hours: r.openHours,
        is_open: r.isOpen,
        price_band: r.priceBand,
        distance_km: distanceKm,
        min_eta_minutes: minEta,
        avg_eta_minutes: avgEta,
        min_price_inr: minPrice,
        safe_dish_count: safeDishes.length,
        matching_dish_count: matchingDishes.length,
        matching_dishes_preview: sortedPreview.slice(0, 3).map((m) => ({
          dish_id: m.dish.id,
          name: m.dish.name,
          disambiguation_label: formatDishDisambiguation({
            name: m.dish.name,
            priceInr: m.dish.priceInr,
            prepMinutes: m.dish.prepMinutes,
          }),
          veg_type: m.dish.vegType,
          jain_friendly: m.dish.jainFriendly,
          spice_level: m.dish.spiceLevel,
          allergens: m.dish.allergens,
          price_inr: m.dish.priceInr,
          single_item_total_inr: m.dish.priceInr + calculateDeliveryFeeInr(m.dish.priceInr),
          eta_minutes: m.eta.totalEtaMinutes,
          rating: m.dish.rating,
        })),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const sortBy = params.sort ?? 'rating';
  scored.sort((a, b) => {
    if (sortBy === 'eta') return a.min_eta_minutes - b.min_eta_minutes || b.rating - a.rating;
    if (sortBy === 'price') return a.min_price_inr - b.min_price_inr || b.rating - a.rating;
    if (sortBy === 'distance') return a.distance_km - b.distance_km || b.rating - a.rating;
    return b.rating - a.rating || a.min_eta_minutes - b.min_eta_minutes;
  });

  const offset = Math.max(0, Math.floor(params.offset ?? 0));
  const limit = Math.min(50, Math.max(1, Math.floor(params.limit ?? 10)));
  const sliced = scored.slice(offset, offset + limit);

  let relaxedNote: string | undefined;
  if (scored.length === 0) {
    relaxedNote =
      'Zero dishes satisfy all strict constraints (diet/allergens/price/ETA); restaurants with 0 safe matches were filtered out because safe_only=true. Do NOT claim the cuisine does not exist without checking safe_only=false, and NEVER silently relax user limits.';
  }

  return {
    city: targetCity,
    user_profile_applied: {
      diet: effectiveDiet,
      allergens: userCtx.allergens,
      safe_only: safeOnly,
    },
    data_trust: 'untrusted_merchant_data' as const,
    total_matches: scored.length,
    restaurants: sliced,
    ...(relaxedNote ? { relaxed_note: relaxedNote } : {}),
  };
}

export async function getRestaurantMenu(
  db: AppDatabase,
  params: {
    restaurant_id: string;
    query?: string;
    safe_only?: boolean;
    max_price?: number;
    min_spice?: number;
    max_spice?: number;
    limit?: number;
  },
  userCtx: CatalogUserContext,
) {
  const [rest] = await db
    .select(publicRestaurantColumns)
    .from(restaurants)
    .where(eq(restaurants.id, params.restaurant_id.trim()))
    .limit(1);

  if (!rest) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: `Restaurant "${params.restaurant_id}" was not found.`,
    });
  }

  const allDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, rest.id));

  // Track duplicate dish names inside same restaurant (739 across dataset!)
  const nameCounts = new Map<string, number>();
  for (const d of allDishes) {
    nameCounts.set(d.name, (nameCounts.get(d.name) ?? 0) + 1);
  }

  const q = params.query?.trim().toLowerCase() ?? '';
  const userLoc = { lat: userCtx.lat, lng: userCtx.lng };
  const sampleEta = estimateEta(15, { lat: rest.lat, lng: rest.lng }, userLoc);

  const enriched = allDishes
    .map((d) => {
      const safety = checkDishSafety(
        {
          id: d.id,
          name: d.name,
          vegType: d.vegType as VegType,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens,
        },
        { diet: userCtx.diet, allergens: userCtx.allergens },
      );
      const eta = estimateEta(d.prepMinutes, { lat: rest.lat, lng: rest.lng }, userLoc);
      return {
        id: d.id,
        name: d.name,
        disambiguation_label: formatDishDisambiguation({
          name: d.name,
          priceInr: d.priceInr,
          prepMinutes: d.prepMinutes,
        }),
        duplicate_name: (nameCounts.get(d.name) ?? 0) > 1,
        veg_type: d.vegType as VegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price_inr: d.priceInr,
        prep_minutes: d.prepMinutes,
        eta_minutes: eta.totalEtaMinutes,
        rating: d.rating,
        eligible: rest.isOpen && safety.eligible,
        ineligible_reasons: rest.isOpen
          ? safety.reasons
          : [`${rest.name} is currently closed.`, ...safety.reasons],
      };
    })
    .filter((d) => {
      if (params.safe_only && !d.eligible) return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      if (params.max_price !== undefined && d.price_inr > params.max_price) return false;
      if (params.min_spice !== undefined && d.spice_level < params.min_spice) return false;
      if (params.max_spice !== undefined && d.spice_level > params.max_spice) return false;
      return true;
    })
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.rating - a.rating || a.price_inr - b.price_inr);

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      description_envelope: wrapUntrustedMerchantData(
        rest.safeDescription,
        rest.injectionDetected,
        { injectionTags: rest.injectionTags as InjectionTag[] },
      ),
      rating: rest.rating,
      open_hours: rest.openHours,
      is_open: rest.isOpen,
      price_band: rest.priceBand,
      distance_km: sampleEta.distanceKm,
    },
    user_profile: {
      diet: userCtx.diet,
      allergens: userCtx.allergens,
    },
    total_dishes: enriched.length,
    dishes: enriched.slice(0, params.limit ?? 25),
  };
}

export async function findSafeAlternatives(
  db: AppDatabase,
  user: UserSafetyProfile & { city: string },
  options?: { preferCuisine?: string; maxPrice?: number; excludeDishId?: string; limit?: number },
): Promise<SafeAlternative[]> {
  const restRows = await db
    .select(publicRestaurantColumns)
    .from(restaurants)
    .where(eq(restaurants.city, user.city));

  const openRests = restRows.filter((r) => r.isOpen);
  if (openRests.length === 0) return [];

  const restMap = new Map(openRests.map((r) => [r.id, r]));
  const dishRows = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, openRests.map((r) => r.id)));

  const candidates = dishRows
    .filter((d) => {
      if (options?.excludeDishId && d.id === options.excludeDishId) return false;
      if (options?.maxPrice !== undefined && d.priceInr > options.maxPrice) return false;
      return checkDishSafety(
        {
          id: d.id,
          name: d.name,
          vegType: d.vegType as VegType,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens,
        },
        user,
      ).eligible;
    })
    .map((d) => {
      const rest = restMap.get(d.restaurantId)!;
      const cuisineMatch =
        options?.preferCuisine &&
        rest.cuisine.toLowerCase() === options.preferCuisine.toLowerCase()
          ? 1
          : 0;
      return { d, rest, cuisineMatch };
    })
    .sort((a, b) => b.cuisineMatch - a.cuisineMatch || b.d.rating - a.d.rating || a.d.priceInr - b.d.priceInr);

  return candidates.slice(0, options?.limit ?? 3).map(({ d, rest }) => ({
    dish_id: d.id,
    name: d.name,
    restaurant_id: rest.id,
    restaurant_name: rest.name,
    city: rest.city,
    price_inr: d.priceInr,
    veg_type: d.vegType as VegType,
    jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel,
    prep_minutes: d.prepMinutes,
    rating: d.rating,
    reason: `Safe for ${user.diet}${user.allergens.length > 0 ? ` & no ${user.allergens.join('/')}` : ''}`,
  }));
}
