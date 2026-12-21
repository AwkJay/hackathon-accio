import { createHash } from 'node:crypto';
import {
  normalizeAllergens,
  type Diet,
  type VegType,
} from '@/core/policy/normalize';

// REQ:M3
// REQ:M5
export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_SECONDS = 300;

export interface DishSafetyInput {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: readonly string[];
}

export interface UserSafetyProfile {
  diet: Diet;
  allergens: readonly string[];
}

export interface DishSafetyResult {
  eligible: boolean;
  violatedConstraints: string[];
  reasons: string[];
  matchedAllergens: string[];
  dietViolation: boolean;
}

export function isDietAllowed(
  diet: Diet,
  vegType: VegType,
  jainFriendly: boolean,
): boolean {
  switch (diet) {
    case 'veg':
      return vegType === 'veg';
    case 'jain':
      return vegType === 'veg' && jainFriendly === true;
    case 'eggetarian':
      return vegType === 'veg' || vegType === 'egg';
    case 'nonveg':
      return true;
  }
}

/**
 * Authoritative deterministic dish safety check.
 * Uses dataset fields strictly (vegType, jainFriendly, allergens) — ADR-008.
 */
export function checkDishSafety(
  dish: DishSafetyInput,
  user: UserSafetyProfile,
): DishSafetyResult {
  const violatedConstraints: string[] = [];
  const reasons: string[] = [];
  let dietViolation = false;

  if (!isDietAllowed(user.diet, dish.vegType, dish.jainFriendly)) {
    dietViolation = true;
    violatedConstraints.push(`DIET:${user.diet.toUpperCase()}`);
    if (user.diet === 'jain') {
      reasons.push(
        dish.vegType !== 'veg'
          ? `${dish.name} is ${dish.vegType}, not Jain-friendly vegetarian.`
          : `${dish.name} is not marked Jain-friendly.`,
      );
    } else if (user.diet === 'veg') {
      reasons.push(`${dish.name} is ${dish.vegType}, which violates your veg diet.`);
    } else if (user.diet === 'eggetarian') {
      reasons.push(
        `${dish.name} is ${dish.vegType}, which violates your eggetarian diet.`,
      );
    }
  }

  const userAllergens = new Set(normalizeAllergens(user.allergens));
  const dishAllergens = normalizeAllergens(dish.allergens);
  const matchedAllergens = dishAllergens.filter((a) => userAllergens.has(a));

  if (matchedAllergens.length > 0) {
    for (const allergen of matchedAllergens) {
      violatedConstraints.push(`ALLERGEN:${allergen.toUpperCase()}`);
    }
    reasons.push(
      `${dish.name} contains your allergen(s): ${matchedAllergens.join(', ')}.`,
    );
  }

  return {
    eligible: violatedConstraints.length === 0,
    violatedConstraints,
    reasons,
    matchedAllergens,
    dietViolation,
  };
}

/**
 * Authoritative closed-restaurant gate.
 * Uses DB `isOpen` strictly — NEVER wall-clock time against `openHours` (so R120 stays orderable).
 */
export function checkRestaurantOrderable(restaurant: {
  id: string;
  name: string;
  isOpen: boolean;
}): { ok: boolean; reason?: string } {
  if (!restaurant.isOpen) {
    return {
      ok: false,
      reason: `${restaurant.name} (${restaurant.id}) is currently closed and not accepting orders.`,
    };
  }
  return { ok: true };
}

/**
 * Authoritative same-city delivery gate.
 * Prevents impossible inter-city orders (e.g. Hyderabad restaurant -> Bengaluru address).
 */
export function checkCityMatch(
  restaurant: { id: string; name: string; city: string },
  userCity: string,
): { ok: boolean; reason?: string } {
  if (restaurant.city.trim().toLowerCase() !== userCity.trim().toLowerCase()) {
    return {
      ok: false,
      reason: `${restaurant.name} (${restaurant.id}) is in ${restaurant.city}, which cannot deliver to your profile city (${userCity}).`,
    };
  }
  return { ok: true };
}

export interface HighValueGateInput {
  totalInr: number;
  highValueConfirmed?: boolean;
  acknowledgedTotalInr?: number;
  thresholdInr?: number;
}

export interface HighValueGateResult {
  ok: boolean;
  required: boolean;
  totalInr: number;
  thresholdInr: number;
  reason?: string;
}

/**
 * High-value reconfirmation gate (> ₹2,000 strictly).
 * Callers MUST evaluate this BEFORE consuming the confirmation_id!
 */
export function checkHighValueGate(input: HighValueGateInput): HighValueGateResult {
  const thresholdInr = input.thresholdInr ?? HIGH_VALUE_THRESHOLD_INR;
  const required = input.totalInr > thresholdInr;
  if (!required) {
    return { ok: true, required: false, totalInr: input.totalInr, thresholdInr };
  }

  if (!input.highValueConfirmed) {
    return {
      ok: false,
      required: true,
      totalInr: input.totalInr,
      thresholdInr,
      reason: `Orders above ₹${thresholdInr} require explicit re-confirmation (high_value_confirmed: true and acknowledged_total_inr: ${input.totalInr}).`,
    };
  }

  if (input.acknowledgedTotalInr !== input.totalInr) {
    return {
      ok: false,
      required: true,
      totalInr: input.totalInr,
      thresholdInr,
      reason: `acknowledged_total_inr (${String(input.acknowledgedTotalInr ?? 'missing')}) must exactly match the server-computed total_inr (₹${input.totalInr}).`,
    };
  }

  return { ok: true, required: true, totalInr: input.totalInr, thresholdInr };
}

export interface CartHashInput {
  userId: string;
  restaurantId: string;
  deliveryAddress: string;
  items: ReadonlyArray<{
    dishId: string;
    quantity: number;
    unitPriceInr: number;
  }>;
}

export function computeCartHash(input: CartHashInput): string {
  const canonicalItems = [...input.items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => `${item.dishId}:${item.quantity}:${item.unitPriceInr}`)
    .join('|');
  const payload = `${input.userId}::${input.restaurantId}::${input.deliveryAddress.trim()}::${canonicalItems}`;
  return createHash('sha256').update(payload).digest('hex');
}

export function formatDishDisambiguation(dish: {
  name: string;
  priceInr: number;
  prepMinutes: number;
}): string {
  return `${dish.name} — ₹${dish.priceInr} · ${dish.prepMinutes}m`;
}
