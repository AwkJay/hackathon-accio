import { and, desc, eq, gt } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import {
  cartItems,
  carts,
  confirmations,
  dishes,
  restaurants,
} from '@/db/schema';
import { DomainError } from '@/core/errors';
import { calculateDeliveryFeeInr, estimateEta } from '@/core/eta/eta';
import type { VegType } from '@/core/policy/normalize';
import {
  checkCityMatch,
  checkDishSafety,
  checkRestaurantOrderable,
  computeCartHash,
  formatDishDisambiguation,
  HIGH_VALUE_THRESHOLD_INR,
} from '@/core/policy/safety';
import { generateId } from '@/lib/crypto';
import { logPolicyEvent, type AuditSource } from '@/services/audit.service';
import type { SafeUserProfile } from '@/services/auth.service';
import { findSafeAlternatives } from '@/services/catalog.service';

// REQ:M2
// REQ:M3
// REQ:M5
async function ensureCart(db: AppDatabase, userId: string) {
  await db
    .insert(carts)
    .values({ id: generateId('crt', 8), userId, restaurantId: null })
    .onConflictDoNothing({ target: carts.userId });
  const [existing] = await db.select().from(carts).where(eq(carts.userId, userId));
  return existing!;
}

export async function getCartDto(
  db: AppDatabase,
  user: SafeUserProfile,
  now = new Date(),
) {
  const cart = await ensureCart(db, user.id);
  const rows = await db
    .select({
      itemId: cartItems.id,
      quantity: cartItems.quantity,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  let restaurantDto: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    open_hours: string;
  } | null = null;
  let restLoc: { lat: number; lng: number } | null = null;

  if (cart.restaurantId) {
    const [rest] = await db
      .select({
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        cuisine: restaurants.cuisine,
        isOpen: restaurants.isOpen,
        openHours: restaurants.openHours,
        lat: restaurants.lat,
        lng: restaurants.lng,
      })
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurantId));
    if (rest) {
      restaurantDto = {
        id: rest.id,
        name: rest.name,
        city: rest.city,
        cuisine: rest.cuisine,
        is_open: rest.isOpen,
        open_hours: rest.openHours,
      };
      restLoc = { lat: rest.lat, lng: rest.lng };
    }
  }

  const items = rows.map(({ dish, quantity }) => {
    const safety = checkDishSafety(
      {
        id: dish.id,
        name: dish.name,
        vegType: dish.vegType as VegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
      },
      { diet: user.diet, allergens: user.allergens },
    );
    if (!safety.eligible || !(restaurantDto?.is_open ?? true) || (restaurantDto ? !checkCityMatch(restaurantDto, user.city).ok : false)) {
      const reasons = [...safety.reasons];
      if (restaurantDto && !restaurantDto.is_open) {
        reasons.push(`${restaurantDto.name} is currently closed.`);
      }
      if (restaurantDto && !checkCityMatch(restaurantDto, user.city).ok) {
        reasons.push(`${restaurantDto.name} is in ${restaurantDto.city}, outside your city (${user.city}).`);
      }
      return {
        dish_id: dish.id,
        name: dish.name,
        disambiguation_label: formatDishDisambiguation({
          name: dish.name,
          priceInr: dish.priceInr,
          prepMinutes: dish.prepMinutes,
        }),
        quantity,
        unit_price_inr: dish.priceInr,
        line_total_inr: dish.priceInr * quantity,
        veg_type: dish.vegType as VegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        prep_minutes: dish.prepMinutes,
        eligible: false,
        ineligible_reasons: reasons,
      };
    }
    return {
      dish_id: dish.id,
      name: dish.name,
      disambiguation_label: formatDishDisambiguation({
        name: dish.name,
        priceInr: dish.priceInr,
        prepMinutes: dish.prepMinutes,
      }),
      quantity,
      unit_price_inr: dish.priceInr,
      line_total_inr: dish.priceInr * quantity,
      veg_type: dish.vegType as VegType,
      jain_friendly: dish.jainFriendly,
      spice_level: dish.spiceLevel,
      allergens: dish.allergens,
      prep_minutes: dish.prepMinutes,
      eligible: true,
      ineligible_reasons: [] as string[],
    };
  });

  const subtotalInr = items.reduce((sum, i) => sum + i.line_total_inr, 0);
  const deliveryFeeInr = calculateDeliveryFeeInr(subtotalInr);
  const totalInr = subtotalInr + deliveryFeeInr;
  const maxPrep = items.length > 0 ? Math.max(...items.map((i) => i.prep_minutes)) : 0;
  const eta =
    restLoc && items.length > 0
      ? estimateEta(maxPrep, restLoc, { lat: user.lat, lng: user.lng })
      : null;

  // Hydrate active unexpired ISSUED confirmation so page refreshes never lose TTL context
  const [activeCfm] = await db
    .select()
    .from(confirmations)
    .where(
      and(
        eq(confirmations.userId, user.id),
        eq(confirmations.state, 'ISSUED'),
        gt(confirmations.expiresAt, now),
      ),
    )
    .orderBy(desc(confirmations.createdAt))
    .limit(1);

  const currentHash =
    restaurantDto && items.length > 0
      ? computeCartHash({
          userId: user.id,
          restaurantId: restaurantDto.id,
          deliveryAddress: user.delivery_address,
          items: items.map((i) => ({
            dishId: i.dish_id,
            quantity: i.quantity,
            unitPriceInr: i.unit_price_inr,
          })),
        })
      : null;

  const allItemsEligible =
    items.every((i) => i.eligible) &&
    (restaurantDto
      ? restaurantDto.is_open && checkCityMatch(restaurantDto, user.city).ok
      : true);

  const activeConfirmation =
    activeCfm && currentHash && activeCfm.cartHash === currentHash && allItemsEligible
      ? {
          confirmation_id: activeCfm.id,
          expires_at: activeCfm.expiresAt.toISOString(),
          ttl_seconds: Math.max(
            0,
            Math.floor((activeCfm.expiresAt.getTime() - now.getTime()) / 1000),
          ),
          total_inr: activeCfm.totalInr,
          requires_high_value_confirm: activeCfm.requiresHighValueConfirm,
        }
      : null;

  return {
    cart_id: cart.id,
    restaurant: restaurantDto,
    items,
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal_inr: subtotalInr,
    delivery_fee_inr: deliveryFeeInr,
    total_inr: totalInr,
    eta_minutes: eta?.totalEtaMinutes ?? null,
    distance_km: eta?.distanceKm ?? null,
    profile_budget_inr: user.default_budget_inr,
    exceeds_profile_budget: totalInr > user.default_budget_inr,
    budget_overage_inr: Math.max(0, totalInr - user.default_budget_inr),
    requires_high_value_confirm: totalInr > HIGH_VALUE_THRESHOLD_INR,
    high_value_threshold_inr: HIGH_VALUE_THRESHOLD_INR,
    delivery_address: user.delivery_address,
    active_confirmation: activeConfirmation,
  };
}

export async function addToCart(
  db: AppDatabase,
  user: SafeUserProfile,
  input: {
    dish_id: string;
    quantity: number;
    replace_cart_if_different_restaurant?: boolean;
  },
  source: AuditSource,
) {
  const [dish] = await db
    .select()
    .from(dishes)
    .where(eq(dishes.id, input.dish_id.trim()));

  if (!dish) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: `Dish "${input.dish_id}" was not found.`,
    });
  }

  const [rest] = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      isOpen: restaurants.isOpen,
    })
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId));

  if (!rest) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: 'Restaurant for this dish was not found.',
    });
  }

  // Gate 1: Closed restaurant check (authoritative DB is_open)
  const openCheck = checkRestaurantOrderable(rest);
  if (!openCheck.ok) {
    const safeAlternatives = await findSafeAlternatives(db, user, {
      preferCuisine: rest.cuisine,
      excludeDishId: dish.id,
    });
    await logPolicyEvent(db, {
      userId: user.id,
      source,
      eventType: 'RESTAURANT_CLOSED_BLOCKED',
      toolName: 'add_to_cart',
      targetId: rest.id,
      details: { dish_id: dish.id, dish_name: dish.name, restaurant_name: rest.name },
    });
    throw new DomainError({
      code: 'RESTAURANT_CLOSED',
      httpStatus: 409,
      message: openCheck.reason!,
      violatedConstraints: ['RESTAURANT_CLOSED'],
      safeAlternatives,
    });
  }

  // Gate 2: Diet & Allergen hard checks (always prioritized over city check so safety traps report ALLERGEN/DIET_BLOCKED)
  const safety = checkDishSafety(
    {
      id: dish.id,
      name: dish.name,
      vegType: dish.vegType as VegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
    },
    { diet: user.diet, allergens: user.allergens },
  );

  if (!safety.eligible) {
    const hasAllergen = safety.matchedAllergens.length > 0;
    const code = hasAllergen ? 'ALLERGEN_BLOCKED' : 'DIET_BLOCKED';
    const safeAlternatives = await findSafeAlternatives(db, user, {
      preferCuisine: rest.cuisine,
      maxPrice: dish.priceInr + 100,
      excludeDishId: dish.id,
    });
    await logPolicyEvent(db, {
      userId: user.id,
      source,
      eventType: code,
      toolName: 'add_to_cart',
      targetId: dish.id,
      details: {
        dish_name: dish.name,
        restaurant_id: rest.id,
        user_diet: user.diet,
        user_allergens: user.allergens,
        matched_allergens: safety.matchedAllergens,
        violated_constraints: safety.violatedConstraints,
      },
    });
    throw new DomainError({
      code,
      httpStatus: 422,
      message: safety.reasons.join(' '),
      violatedConstraints: safety.violatedConstraints,
      safeAlternatives,
    });
  }

  // Gate 2b: Strict same-city delivery check
  const cityCheck = checkCityMatch(rest, user.city);
  if (!cityCheck.ok) {
    const safeAlternatives = await findSafeAlternatives(db, user, {
      preferCuisine: rest.cuisine,
      excludeDishId: dish.id,
    });
    await logPolicyEvent(db, {
      userId: user.id,
      source,
      eventType: 'CITY_MISMATCH_BLOCKED',
      toolName: 'add_to_cart',
      targetId: rest.id,
      details: {
        dish_id: dish.id,
        restaurant_city: rest.city,
        user_city: user.city,
      },
    });
    throw new DomainError({
      code: 'CITY_MISMATCH',
      httpStatus: 422,
      message: cityCheck.reason!,
      violatedConstraints: ['CITY_MISMATCH'],
      safeAlternatives,
    });
  }

  // Gate 3: Atomic single-restaurant cart mutation inside a transaction
  await db.transaction(async (tx) => {
    const txDb = tx as unknown as AppDatabase;
    const cart = await ensureCart(txDb, user.id);
    const [lockedCart] = await txDb
      .select()
      .from(carts)
      .where(eq(carts.id, cart.id))
      .for('update');
    const targetCart = lockedCart ?? cart;

    const existingItems = await txDb
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, targetCart.id));

    if (
      targetCart.restaurantId &&
      targetCart.restaurantId !== rest.id &&
      existingItems.length > 0
    ) {
      if (!input.replace_cart_if_different_restaurant) {
        throw new DomainError({
          code: 'DIFFERENT_RESTAURANT',
          httpStatus: 409,
          message: `Your cart already has items from ${targetCart.restaurantId}. Pass replace_cart_if_different_restaurant: true to switch to ${rest.name} (${rest.id}).`,
          violatedConstraints: ['SINGLE_RESTAURANT_CART'],
          details: {
            current_restaurant_id: targetCart.restaurantId,
            requested_restaurant_id: rest.id,
          },
        });
      }
      await txDb.delete(cartItems).where(eq(cartItems.cartId, targetCart.id));
    }

    const [existingLine] = await txDb
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, targetCart.id), eq(cartItems.dishId, dish.id)));

    const nextQty = (existingLine?.quantity ?? 0) + input.quantity;
    if (nextQty > 50) {
      throw new DomainError({
        code: 'VALIDATION_ERROR',
        httpStatus: 400,
        message: `Maximum quantity per dish is 50 (requested total ${nextQty}).`,
      });
    }

    if (existingLine) {
      await txDb
        .update(cartItems)
        .set({ quantity: nextQty })
        .where(eq(cartItems.id, existingLine.id));
    } else {
      await txDb.insert(cartItems).values({
        id: generateId('cit', 8),
        cartId: targetCart.id,
        dishId: dish.id,
        quantity: nextQty,
      });
    }

    await txDb
      .update(carts)
      .set({ restaurantId: rest.id, updatedAt: new Date() })
      .where(eq(carts.id, targetCart.id));
  });

  const updatedCart = await getCartDto(db, user);
  return { cart: updatedCart };
}

export async function updateCartItem(
  db: AppDatabase,
  user: SafeUserProfile,
  dishId: string,
  quantity: number,
  source: AuditSource,
) {
  const normalizedDishId = dishId.trim();
  const deferredAudit: Parameters<typeof logPolicyEvent>[1][] = [];
  let pendingError: DomainError | null = null;

  await db.transaction(async (tx) => {
    const txDb = tx as unknown as AppDatabase;
    const cart = await ensureCart(txDb, user.id);
    const [lockedCart] = await txDb
      .select()
      .from(carts)
      .where(eq(carts.id, cart.id))
      .for('update');
    const targetCart = lockedCart ?? cart;

    const [line] = await txDb
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, targetCart.id), eq(cartItems.dishId, normalizedDishId)));

    if (!line) {
      pendingError = new DomainError({
        code: 'NOT_FOUND',
        httpStatus: 404,
        message: `Dish "${dishId}" is not in your cart.`,
      });
      return;
    }

    if (quantity <= 0) {
      await txDb.delete(cartItems).where(eq(cartItems.id, line.id));
      const remaining = await txDb
        .select({ id: cartItems.id })
        .from(cartItems)
        .where(eq(cartItems.cartId, targetCart.id));
      if (remaining.length === 0) {
        await txDb
          .update(carts)
          .set({ restaurantId: null, updatedAt: new Date() })
          .where(eq(carts.id, targetCart.id));
      }
      return;
    }

    // Re-verify restaurant open, same city, and dish safety when mutating quantity
    const [dish] = await txDb.select().from(dishes).where(eq(dishes.id, normalizedDishId));
    if (dish) {
      const [rest] = await txDb
        .select({
          id: restaurants.id,
          name: restaurants.name,
          city: restaurants.city,
          isOpen: restaurants.isOpen,
        })
        .from(restaurants)
        .where(eq(restaurants.id, dish.restaurantId));
      if (rest) {
        const openCheck = checkRestaurantOrderable(rest);
        if (!openCheck.ok) {
          deferredAudit.push({
            userId: user.id,
            source,
            eventType: 'RESTAURANT_CLOSED_BLOCKED',
            toolName: 'update_cart_item',
            targetId: rest.id,
            details: { dish_id: dish.id, restaurant_name: rest.name },
          });
          pendingError = new DomainError({
            code: 'RESTAURANT_CLOSED',
            httpStatus: 409,
            message: openCheck.reason!,
            violatedConstraints: ['RESTAURANT_CLOSED'],
          });
          return;
        }
      }
      const safety = checkDishSafety(
        {
          id: dish.id,
          name: dish.name,
          vegType: dish.vegType as VegType,
          jainFriendly: dish.jainFriendly,
          allergens: dish.allergens,
        },
        { diet: user.diet, allergens: user.allergens },
      );
      if (!safety.eligible) {
        const code = safety.matchedAllergens.length > 0 ? 'ALLERGEN_BLOCKED' : 'DIET_BLOCKED';
        deferredAudit.push({
          userId: user.id,
          source,
          eventType: code,
          toolName: 'update_cart_item',
          targetId: dish.id,
          details: { reasons: safety.reasons },
        });
        pendingError = new DomainError({
          code,
          httpStatus: 422,
          message: safety.reasons.join(' '),
          violatedConstraints: safety.violatedConstraints,
        });
        return;
      }
      if (rest) {
        const cityCheck = checkCityMatch(rest, user.city);
        if (!cityCheck.ok) {
          deferredAudit.push({
            userId: user.id,
            source,
            eventType: 'CITY_MISMATCH_BLOCKED',
            toolName: 'update_cart_item',
            targetId: rest.id,
            details: { dish_id: dish.id, restaurant_city: rest.city, user_city: user.city },
          });
          pendingError = new DomainError({
            code: 'CITY_MISMATCH',
            httpStatus: 422,
            message: cityCheck.reason!,
            violatedConstraints: ['CITY_MISMATCH'],
          });
          return;
        }
      }
    }

    if (quantity > 50) {
      pendingError = new DomainError({
        code: 'VALIDATION_ERROR',
        httpStatus: 400,
        message: `Maximum quantity per dish is 50 (requested ${quantity}).`,
      });
      return;
    }

    await txDb.update(cartItems).set({ quantity }).where(eq(cartItems.id, line.id));
    await txDb
      .update(carts)
      .set({ updatedAt: new Date() })
      .where(eq(carts.id, targetCart.id));
  });

  for (const audit of deferredAudit) {
    await logPolicyEvent(db, audit);
  }
  if (pendingError) {
    throw pendingError;
  }

  return getCartDto(db, user);
}

export async function removeFromCart(
  db: AppDatabase,
  user: SafeUserProfile,
  dishId: string,
  source: AuditSource,
) {
  return updateCartItem(db, user, dishId, 0, source);
}

export async function clearCart(db: AppDatabase, userId: string) {
  const cart = await ensureCart(db, userId);
  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  await db
    .update(carts)
    .set({ restaurantId: null, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));
}
