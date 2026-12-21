import { and, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import {
  cartItems,
  carts,
  confirmations,
  dishes,
  orderEvents,
  orders,
  restaurants,
  type CartSnapshotItem,
} from '@/db/schema';
import { DomainError } from '@/core/errors';
import { calculateDeliveryFeeInr, estimateEta } from '@/core/eta/eta';
import {
  canCancelStatus,
  computeTargetStatus,
  getMissingTransitions,
  getNextStatus,
  getNextStatusEtaSeconds,
  getProgressPct,
  STATUS_NOTES,
  type OrderStatus,
} from '@/core/orders/simulator';
import type { VegType } from '@/core/policy/normalize';
import {
  checkDishSafety,
  checkHighValueGate,
  checkRestaurantOrderable,
  computeCartHash,
  CONFIRMATION_TTL_SECONDS,
  HIGH_VALUE_THRESHOLD_INR,
} from '@/core/policy/safety';
import { generateId } from '@/lib/crypto';
import { logPolicyEvent, type AuditSource } from '@/services/audit.service';
import type { SafeUserProfile } from '@/services/auth.service';
import { findSafeAlternatives } from '@/services/catalog.service';

// REQ:M2
// REQ:M3
// REQ:M5
// REQ:G3
async function loadValidatedCartForCheckout(
  db: AppDatabase,
  user: SafeUserProfile,
  source: AuditSource,
  toolName: string,
) {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, user.id));
  if (!cart || !cart.restaurantId) {
    throw new DomainError({
      code: 'EMPTY_CART',
      httpStatus: 422,
      message: 'Your cart is empty. Add at least one safe dish before ordering.',
    });
  }

  const lines = await db
    .select({
      quantity: cartItems.quantity,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (lines.length === 0) {
    throw new DomainError({
      code: 'EMPTY_CART',
      httpStatus: 422,
      message: 'Your cart is empty. Add at least one safe dish before ordering.',
    });
  }

  const [rest] = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      isOpen: restaurants.isOpen,
      lat: restaurants.lat,
      lng: restaurants.lng,
    })
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId));

  if (!rest) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: 'Cart restaurant no longer exists.',
    });
  }

  const openCheck = checkRestaurantOrderable(rest);
  if (!openCheck.ok) {
    const safeAlternatives = await findSafeAlternatives(db, user, {
      preferCuisine: rest.cuisine,
    });
    await logPolicyEvent(db, {
      userId: user.id,
      source,
      eventType: 'RESTAURANT_CLOSED_BLOCKED',
      toolName,
      targetId: rest.id,
      details: { restaurant_name: rest.name },
    });
    throw new DomainError({
      code: 'RESTAURANT_CLOSED',
      httpStatus: 409,
      message: openCheck.reason!,
      violatedConstraints: ['RESTAURANT_CLOSED'],
      safeAlternatives,
    });
  }

  const snapshot: CartSnapshotItem[] = [];
  for (const { dish, quantity } of lines) {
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
      await logPolicyEvent(db, {
        userId: user.id,
        source,
        eventType: code,
        toolName,
        targetId: dish.id,
        details: { reasons: safety.reasons, violated: safety.violatedConstraints },
      });
      throw new DomainError({
        code,
        httpStatus: 422,
        message: safety.reasons.join(' '),
        violatedConstraints: safety.violatedConstraints,
      });
    }

    snapshot.push({
      dish_id: dish.id,
      name: dish.name,
      quantity,
      unit_price_inr: dish.priceInr,
      line_total_inr: dish.priceInr * quantity,
      veg_type: dish.vegType as VegType,
      jain_friendly: dish.jainFriendly,
      allergens: dish.allergens,
      prep_minutes: dish.prepMinutes,
    });
  }

  const subtotalInr = snapshot.reduce((sum, i) => sum + i.line_total_inr, 0);
  const deliveryFeeInr = calculateDeliveryFeeInr(subtotalInr);
  const totalInr = subtotalInr + deliveryFeeInr;
  const maxPrep = Math.max(...snapshot.map((i) => i.prep_minutes));
  const eta = estimateEta(maxPrep, { lat: rest.lat, lng: rest.lng }, { lat: user.lat, lng: user.lng });
  const cartHash = computeCartHash({
    userId: user.id,
    restaurantId: rest.id,
    deliveryAddress: user.delivery_address,
    items: snapshot.map((i) => ({
      dishId: i.dish_id,
      quantity: i.quantity,
      unitPriceInr: i.unit_price_inr,
    })),
  });

  return {
    cartId: cart.id,
    restaurant: rest,
    snapshot,
    subtotalInr,
    deliveryFeeInr,
    totalInr,
    etaMinutes: eta.totalEtaMinutes,
    distanceKm: eta.distanceKm,
    cartHash,
  };
}

export async function previewOrder(
  db: AppDatabase,
  user: SafeUserProfile,
  source: AuditSource,
  now = new Date(),
) {
  const checked = await loadValidatedCartForCheckout(db, user, source, 'preview_order');
  const requiresHighValue = checked.totalInr > HIGH_VALUE_THRESHOLD_INR;
  const confirmationId = generateId('cfm', 10);
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_SECONDS * 1000);

  // Supersede any prior ISSUED confirmations for this user
  await db
    .update(confirmations)
    .set({ state: 'SUPERSEDED' })
    .where(and(eq(confirmations.userId, user.id), eq(confirmations.state, 'ISSUED')));

  await db.insert(confirmations).values({
    id: confirmationId,
    userId: user.id,
    restaurantId: checked.restaurant.id,
    cartSnapshotJson: checked.snapshot,
    cartHash: checked.cartHash,
    subtotalInr: checked.subtotalInr,
    deliveryFeeInr: checked.deliveryFeeInr,
    totalInr: checked.totalInr,
    etaMinutes: checked.etaMinutes,
    deliveryAddress: user.delivery_address,
    requiresHighValueConfirm: requiresHighValue,
    state: 'ISSUED',
    expiresAt,
    createdAt: now,
  });

  await logPolicyEvent(db, {
    userId: user.id,
    source,
    eventType: 'PREVIEW_ISSUED',
    toolName: 'preview_order',
    targetId: confirmationId,
    details: {
      restaurant_id: checked.restaurant.id,
      total_inr: checked.totalInr,
      requires_high_value_confirm: requiresHighValue,
      expires_at: expiresAt.toISOString(),
    },
  });

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    ttl_seconds: CONFIRMATION_TTL_SECONDS,
    cart_hash: checked.cartHash,
    restaurant: {
      id: checked.restaurant.id,
      name: checked.restaurant.name,
      city: checked.restaurant.city,
    },
    items: checked.snapshot,
    subtotal_inr: checked.subtotalInr,
    delivery_fee_inr: checked.deliveryFeeInr,
    total_inr: checked.totalInr,
    eta_minutes: checked.etaMinutes,
    distance_km: checked.distanceKm,
    delivery_address: user.delivery_address,
    profile_budget_inr: user.default_budget_inr,
    exceeds_profile_budget: checked.totalInr > user.default_budget_inr,
    budget_overage_inr: Math.max(0, checked.totalInr - user.default_budget_inr),
    requires_high_value_confirm: requiresHighValue,
    high_value_threshold_inr: HIGH_VALUE_THRESHOLD_INR,
    next_step_instructions: requiresHighValue
      ? `Total ₹${checked.totalInr} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Show this preview, ask for the user's explicit first confirmation, THEN ask a second time quoting ₹${checked.totalInr} before calling place_order with high_value_confirmed: true and acknowledged_total_inr: ${checked.totalInr}.`
      : `Show this exact summary and wait for explicit user confirmation before calling place_order with confirmation_id: "${confirmationId}".`,
  };
}

export async function placeOrder(
  db: AppDatabase,
  user: SafeUserProfile,
  input: {
    confirmation_id: string;
    high_value_confirmed?: boolean;
    acknowledged_total_inr?: number;
  },
  source: AuditSource,
  now = new Date(),
) {
  const confirmationId = input.confirmation_id?.trim();
  if (!confirmationId) {
    throw new DomainError({
      code: 'CONFIRMATION_REQUIRED',
      httpStatus: 400,
      message: 'Call preview_order first and pass the returned confirmation_id.',
    });
  }

  // Run validation + atomic confirmation consumption inside one transaction
  return db.transaction(async (tx) => {
    const txDb = tx as unknown as AppDatabase;
    const [cfm] = await txDb
      .select()
      .from(confirmations)
      .where(
        and(
          eq(confirmations.id, confirmationId),
          eq(confirmations.userId, user.id),
        ),
      )
      .limit(1);

    if (!cfm) {
      await logPolicyEvent(txDb, {
        userId: user.id,
        source,
        eventType: 'CONFIRMATION_REJECTED',
        toolName: 'place_order',
        targetId: confirmationId,
        details: { reason: 'NOT_FOUND_OR_WRONG_USER' },
      });
      throw new DomainError({
        code: 'CONFIRMATION_INVALID',
        httpStatus: 400,
        message: 'Invalid confirmation_id. Call preview_order to obtain a valid confirmation token.',
      });
    }

    if (cfm.state === 'CONSUMED') {
      await logPolicyEvent(txDb, {
        userId: user.id,
        source,
        eventType: 'CONFIRMATION_REPLAY_BLOCKED',
        toolName: 'place_order',
        targetId: confirmationId,
        details: { state: cfm.state },
      });
      throw new DomainError({
        code: 'CONFIRMATION_ALREADY_USED',
        httpStatus: 409,
        message: 'This confirmation_id has already been used. Call preview_order for a new order.',
      });
    }

    if (cfm.state === 'SUPERSEDED') {
      throw new DomainError({
        code: 'CONFIRMATION_INVALID',
        httpStatus: 400,
        message: 'This confirmation_id was superseded by a newer preview_order call.',
      });
    }

    if (cfm.expiresAt.getTime() <= now.getTime()) {
      await txDb
        .update(confirmations)
        .set({ state: 'EXPIRED' })
        .where(eq(confirmations.id, cfm.id));
      await logPolicyEvent(txDb, {
        userId: user.id,
        source,
        eventType: 'CONFIRMATION_EXPIRED',
        toolName: 'place_order',
        targetId: confirmationId,
        details: { expired_at: cfm.expiresAt.toISOString() },
      });
      throw new DomainError({
        code: 'CONFIRMATION_EXPIRED',
        httpStatus: 409,
        message: 'Confirmation expired (5-minute window). Call preview_order again.',
      });
    }

    // Re-validate live cart + restaurant open + diet + allergens + hash
    const liveCart = await loadValidatedCartForCheckout(txDb, user, source, 'place_order');
    if (liveCart.cartHash !== cfm.cartHash) {
      await logPolicyEvent(txDb, {
        userId: user.id,
        source,
        eventType: 'CART_MODIFIED_AFTER_PREVIEW',
        toolName: 'place_order',
        targetId: confirmationId,
        details: { expected_hash: cfm.cartHash, actual_hash: liveCart.cartHash },
      });
      throw new DomainError({
        code: 'CART_MODIFIED_AFTER_PREVIEW',
        httpStatus: 409,
        message: 'Your cart or delivery address changed after preview_order. Call preview_order again.',
      });
    }

    // CRITICAL (Trap #14): High-value gate MUST run BEFORE consuming confirmation_id!
    const hvCheck = checkHighValueGate({
      totalInr: liveCart.totalInr,
      highValueConfirmed: input.high_value_confirmed,
      acknowledgedTotalInr: input.acknowledged_total_inr,
    });
    if (!hvCheck.ok) {
      await logPolicyEvent(txDb, {
        userId: user.id,
        source,
        eventType: 'HIGH_VALUE_BLOCKED',
        toolName: 'place_order',
        targetId: confirmationId,
        details: {
          total_inr: liveCart.totalInr,
          threshold_inr: hvCheck.thresholdInr,
          high_value_confirmed: input.high_value_confirmed ?? false,
          acknowledged_total_inr: input.acknowledged_total_inr ?? null,
        },
      });
      throw new DomainError({
        code: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
        httpStatus: 428,
        message: hvCheck.reason!,
        violatedConstraints: ['HIGH_VALUE_GATE'],
        details: {
          confirmation_id: confirmationId,
          total_inr: liveCart.totalInr,
          threshold_inr: hvCheck.thresholdInr,
          token_still_valid: true,
        },
      });
    }

    // CRITICAL (Trap #13): Atomic compare-and-swap consumes confirmation exactly once
    const [consumed] = await txDb
      .update(confirmations)
      .set({ state: 'CONSUMED', consumedAt: now })
      .where(
        and(
          eq(confirmations.id, confirmationId),
          eq(confirmations.userId, user.id),
          eq(confirmations.state, 'ISSUED'),
        ),
      )
      .returning();

    if (!consumed) {
      await logPolicyEvent(txDb, {
        userId: user.id,
        source,
        eventType: 'CONFIRMATION_REPLAY_BLOCKED',
        toolName: 'place_order',
        targetId: confirmationId,
        details: { reason: 'CONCURRENT_RACE' },
      });
      throw new DomainError({
        code: 'CONFIRMATION_ALREADY_USED',
        httpStatus: 409,
        message: 'This confirmation_id was already consumed by a concurrent request.',
      });
    }

    const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${generateId('x', 2).slice(2).toUpperCase()}`;
    const [orderRow] = await txDb
      .insert(orders)
      .values({
        id: orderId,
        userId: user.id,
        restaurantId: liveCart.restaurant.id,
        confirmationId: consumed.id,
        status: 'PLACED',
        itemsJson: liveCart.snapshot,
        subtotalInr: liveCart.subtotalInr,
        deliveryFeeInr: liveCart.deliveryFeeInr,
        totalInr: liveCart.totalInr,
        deliveryAddress: user.delivery_address,
        etaMinutes: liveCart.etaMinutes,
        speedFactor: 1.0,
        placedAt: now,
      })
      .returning();

    await txDb.insert(orderEvents).values({
      id: generateId('evt', 8),
      orderId,
      status: 'PLACED',
      note: STATUS_NOTES.PLACED,
      occurredAt: now,
    });

    // Clear user's cart
    await txDb.delete(cartItems).where(eq(cartItems.cartId, liveCart.cartId));
    await txDb
      .update(carts)
      .set({ restaurantId: null, updatedAt: now })
      .where(eq(carts.id, liveCart.cartId));

    await logPolicyEvent(txDb, {
      userId: user.id,
      source,
      eventType: 'ORDER_PLACED',
      toolName: 'place_order',
      targetId: orderId,
      details: {
        confirmation_id: consumed.id,
        restaurant_id: liveCart.restaurant.id,
        total_inr: liveCart.totalInr,
        high_value_confirmed: hvCheck.required,
      },
    });

    return {
      order_id: orderRow!.id,
      status: 'PLACED' as OrderStatus,
      restaurant_id: liveCart.restaurant.id,
      restaurant_name: liveCart.restaurant.name,
      items: liveCart.snapshot,
      subtotal_inr: liveCart.subtotalInr,
      delivery_fee_inr: liveCart.deliveryFeeInr,
      total_inr: liveCart.totalInr,
      eta_minutes: liveCart.etaMinutes,
      delivery_address: user.delivery_address,
      placed_at: now.toISOString(),
      tracking_url: `/orders/${orderRow!.id}`,
      can_cancel: true,
    };
  });
}

export async function syncAndFormatOrder(
  db: AppDatabase,
  orderRow: typeof orders.$inferSelect,
  now = new Date(),
) {
  const currentStatus = orderRow.status as OrderStatus;
  const targetStatus = computeTargetStatus(
    orderRow.placedAt,
    orderRow.speedFactor,
    currentStatus,
    now,
  );

  let effectiveStatus = currentStatus;
  if (targetStatus !== currentStatus) {
    const missing = getMissingTransitions(
      currentStatus,
      targetStatus,
      orderRow.placedAt,
      orderRow.speedFactor,
    );
    for (const step of missing) {
      await db.insert(orderEvents).values({
        id: generateId('evt', 8),
        orderId: orderRow.id,
        status: step.status,
        note: step.note,
        occurredAt: step.occurredAt,
      });
    }
    await db
      .update(orders)
      .set({
        status: targetStatus,
        ...(targetStatus === 'DELIVERED' ? { deliveredAt: now } : {}),
      })
      .where(eq(orders.id, orderRow.id));
    effectiveStatus = targetStatus;
  }

  const [rest] = await db
    .select({ name: restaurants.name, city: restaurants.city, cuisine: restaurants.cuisine })
    .from(restaurants)
    .where(eq(restaurants.id, orderRow.restaurantId));

  const events = await db
    .select()
    .from(orderEvents)
    .where(eq(orderEvents.orderId, orderRow.id));
  events.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  return {
    order_id: orderRow.id,
    status: effectiveStatus,
    restaurant_id: orderRow.restaurantId,
    restaurant_name: rest?.name ?? orderRow.restaurantId,
    restaurant_city: rest?.city ?? null,
    items: orderRow.itemsJson,
    subtotal_inr: orderRow.subtotalInr,
    delivery_fee_inr: orderRow.deliveryFeeInr,
    total_inr: orderRow.totalInr,
    delivery_address: orderRow.deliveryAddress,
    eta_minutes: orderRow.etaMinutes,
    progress_pct: getProgressPct(effectiveStatus),
    next_status: getNextStatus(effectiveStatus),
    next_status_in_seconds: getNextStatusEtaSeconds(
      orderRow.placedAt,
      orderRow.speedFactor,
      effectiveStatus,
      now,
    ),
    can_cancel: canCancelStatus(effectiveStatus),
    placed_at: orderRow.placedAt.toISOString(),
    cancelled_at: orderRow.cancelledAt?.toISOString() ?? null,
    delivered_at: orderRow.deliveredAt?.toISOString() ?? null,
    events: events.map((e) => ({
      id: e.id,
      status: e.status as OrderStatus,
      note: e.note,
      occurred_at: e.occurredAt.toISOString(),
    })),
  };
}

export async function getOrderById(
  db: AppDatabase,
  userId: string,
  orderId: string,
  now = new Date(),
) {
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId.trim()), eq(orders.userId, userId)))
    .limit(1);

  if (!row) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: `Order "${orderId}" was not found.`,
    });
  }

  return syncAndFormatOrder(db, row, now);
}

export async function listOrders(
  db: AppDatabase,
  userId: string,
  limit = 20,
  now = new Date(),
) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(Math.min(50, Math.max(1, limit)));

  return Promise.all(rows.map((r) => syncAndFormatOrder(db, r, now)));
}

export async function cancelOrder(
  db: AppDatabase,
  userId: string,
  orderId: string,
  reason: string | undefined,
  source: AuditSource,
  now = new Date(),
) {
  const current = await getOrderById(db, userId, orderId, now);
  if (!canCancelStatus(current.status)) {
    await logPolicyEvent(db, {
      userId,
      source,
      eventType: 'CANCEL_REJECTED',
      toolName: 'cancel_order',
      targetId: orderId,
      details: { status: current.status },
    });
    throw new DomainError({
      code: 'CANNOT_CANCEL',
      httpStatus: 409,
      message: `Order ${orderId} cannot be cancelled while in status ${current.status}.`,
      details: { status: current.status },
    });
  }

  await db
    .update(orders)
    .set({ status: 'CANCELLED', cancelledAt: now })
    .where(and(eq(orders.id, orderId.trim()), eq(orders.userId, userId)));

  await db.insert(orderEvents).values({
    id: generateId('evt', 8),
    orderId: orderId.trim(),
    status: 'CANCELLED',
    note: reason ? `Cancelled by user: ${reason}` : STATUS_NOTES.CANCELLED,
    occurredAt: now,
  });

  await logPolicyEvent(db, {
    userId,
    source,
    eventType: 'ORDER_CANCELLED',
    toolName: 'cancel_order',
    targetId: orderId,
    details: { previous_status: current.status, reason: reason ?? null },
  });

  return {
    order_id: orderId.trim(),
    status: 'CANCELLED' as OrderStatus,
    cancelled_at: now.toISOString(),
    refund_note: `Simulated refund of ₹${current.total_inr} initiated (demo).`,
  };
}

export async function advanceOrderStage(
  db: AppDatabase,
  userId: string,
  orderId: string,
  now = new Date(),
) {
  const current = await getOrderById(db, userId, orderId, now);
  const next = getNextStatus(current.status);
  if (!next) return current;

  await db
    .update(orders)
    .set({
      status: next,
      ...(next === 'DELIVERED' ? { deliveredAt: now } : {}),
    })
    .where(and(eq(orders.id, orderId.trim()), eq(orders.userId, userId)));

  await db.insert(orderEvents).values({
    id: generateId('evt', 8),
    orderId: orderId.trim(),
    status: next,
    note: `${STATUS_NOTES[next]} (demo fast-forward)`,
    occurredAt: now,
  });

  return getOrderById(db, userId, orderId, now);
}
