import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDbContext, type DbContext } from '@/db/client';
import {
  confirmations,
  dishes,
  groupOrders,
  orderEvents,
  policyAuditEvents,
  restaurants,
  users,
} from '@/db/schema';
import { seedDatabase } from '../../scripts/seed';
import { createEvalToken } from '@/services/auth.service';
import { addToCart, updateCartItem } from '@/services/cart.service';
import { searchRestaurants } from '@/services/catalog.service';
import {
  addGroupOrderItem,
  createGroupOrder,
  getGroupOrderByCode,
  importGroupToHostCart,
} from '@/services/group.service';
import {
  cancelOrder,
  getOrderById,
  placeOrder,
  previewOrder,
} from '@/services/order.service';

let ctx: DbContext;

beforeAll(async () => {
  ctx = await createDbContext({ pgliteDataDir: null, autoMigrate: true });
  await seedDatabase(ctx.db);
});

afterAll(async () => {
  await ctx.close();
});

describe('hardening regressions: audit persistence, cart/order races, search, and group orders', () => {
  it('persists policy audit events and EXPIRED state when placeOrder rejects inside transaction', async () => {
    const user = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    await addToCart(ctx.db, user.profile, { dish_id: 'D0001', quantity: 7 }, 'mcp');
    const preview = await previewOrder(ctx.db, user.profile, 'mcp');

    // High-value reject -> audit row MUST persist
    await expect(
      placeOrder(ctx.db, user.profile, { confirmation_id: preview.confirmation_id }, 'mcp'),
    ).rejects.toMatchObject({ code: 'HIGH_VALUE_CONFIRMATION_REQUIRED' });

    const hvAudits = await ctx.db
      .select()
      .from(policyAuditEvents)
      .where(
        and(
          eq(policyAuditEvents.userId, user.user_id),
          eq(policyAuditEvents.eventType, 'HIGH_VALUE_BLOCKED'),
        ),
      );
    expect(hvAudits.length).toBeGreaterThanOrEqual(1);

    // Expired confirmation -> state MUST update to EXPIRED + audit row persisted
    await expect(
      placeOrder(
        ctx.db,
        user.profile,
        { confirmation_id: preview.confirmation_id },
        'mcp',
        new Date(Date.now() + 10 * 60_000),
      ),
    ).rejects.toMatchObject({ code: 'CONFIRMATION_EXPIRED' });

    const [cfmRow] = await ctx.db
      .select({ state: confirmations.state })
      .from(confirmations)
      .where(eq(confirmations.id, preview.confirmation_id));
    expect(cfmRow?.state).toBe('EXPIRED');

    const expAudits = await ctx.db
      .select()
      .from(policyAuditEvents)
      .where(
        and(
          eq(policyAuditEvents.userId, user.user_id),
          eq(policyAuditEvents.eventType, 'CONFIRMATION_EXPIRED'),
        ),
      );
    expect(expAudits.length).toBeGreaterThanOrEqual(1);
  });

  it('rejects quantity > 50 instead of silently clamping and blocks updateCartItem if restaurant closes', async () => {
    const user = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    await addToCart(ctx.db, user.profile, { dish_id: 'D0001', quantity: 20 }, 'mcp');
    await addToCart(ctx.db, user.profile, { dish_id: 'D0001', quantity: 20 }, 'mcp');
    await expect(
      addToCart(ctx.db, user.profile, { dish_id: 'D0001', quantity: 15 }, 'mcp'),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 400 });

    // Simulate restaurant closing between add_to_cart and update_cart_item
    await ctx.db
      .update(restaurants)
      .set({ isOpen: false })
      .where(eq(restaurants.id, 'R001'));
    try {
      await expect(
        updateCartItem(ctx.db, user.profile, 'D0001', 5, 'mcp'),
      ).rejects.toMatchObject({ code: 'RESTAURANT_CLOSED', httpStatus: 409 });
    } finally {
      await ctx.db
        .update(restaurants)
        .set({ isOpen: true })
        .where(eq(restaurants.id, 'R001'));
    }
  });

  it('deduplicates order_events under concurrent lifecycle sync and blocks late cancel', async () => {
    const user = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    await addToCart(ctx.db, user.profile, { dish_id: 'D0001', quantity: 1 }, 'mcp');
    const prev = await previewOrder(ctx.db, user.profile, 'mcp');
    const placed = await placeOrder(
      ctx.db,
      user.profile,
      { confirmation_id: prev.confirmation_id },
      'mcp',
    );

    const future = new Date(Date.now() + 90_000); // OUT_FOR_DELIVERY
    await Promise.all([
      getOrderById(ctx.db, user.user_id, placed.order_id, future),
      getOrderById(ctx.db, user.user_id, placed.order_id, future),
    ]);

    const events = await ctx.db
      .select()
      .from(orderEvents)
      .where(eq(orderEvents.orderId, placed.order_id));
    const statuses = events.map((e) => e.status);
    expect(new Set(statuses).size).toBe(statuses.length);

    await expect(
      cancelOrder(ctx.db, user.user_id, placed.order_id, 'Too late', 'mcp', future),
    ).rejects.toMatchObject({ code: 'CANNOT_CANCEL', httpStatus: 409 });
  });

  it('prevents placeholder word searches and handles multi-word queries + negative offsets', async () => {
    const placeholderHit = await searchRestaurants(
      ctx.db,
      { query: 'untrusted', city: 'Bengaluru', include_closed: true, limit: 25 },
      { city: 'Bengaluru', lat: 12.968, lng: 77.5871, diet: 'nonveg', allergens: [] },
    );
    expect(placeholderHit.total_matches).toBe(0);

    const negOffset = await searchRestaurants(
      ctx.db,
      { city: 'Bengaluru', offset: -5, limit: 2 },
      { city: 'Bengaluru', lat: 12.968, lng: 77.5871, diet: 'nonveg', allergens: [] },
    );
    expect(negOffset.restaurants.length).toBeLessThanOrEqual(2);
    expect(negOffset.total_matches).toBeGreaterThan(2);

    const multiWord = await searchRestaurants(
      ctx.db,
      { query: 'spicy masala', city: 'Bengaluru', limit: 10 },
      { city: 'Bengaluru', lat: 12.968, lng: 77.5871, diet: 'veg', allergens: [] },
    );
    expect(multiWord.total_matches).toBeGreaterThan(0);
  });

  it('enforces group order expiry, host-only import, stricter member merges, and allergen intersection', async () => {
    const host = await createEvalToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });
    const other = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });

    const [peanutDish] = await ctx.db
      .select()
      .from(dishes)
      .where(and(eq(dishes.restaurantId, 'R001')))
      .limit(10)
      .then((rows) => rows.filter((d) => d.allergens.includes('peanut')));
    const [safeDish] = await ctx.db
      .select()
      .from(dishes)
      .where(and(eq(dishes.restaurantId, 'R001')))
      .limit(10)
      .then((rows) => rows.filter((d) => !d.allergens.includes('peanut') && d.vegType === 'veg'));
    expect(safeDish).toBeDefined();

    const grp = await createGroupOrder(ctx.db, host.profile, {
      restaurant_id: 'R001',
      title: 'Team Lunch',
    });

    // Friend adds safe dish with no allergy, then rejoins with stricter peanut allergy!
    await addGroupOrderItem(ctx.db, grp.code, {
      member_name: 'Asha',
      member_diet: 'nonveg',
      member_allergens: [],
      dish_id: safeDish!.id,
      quantity: 1,
    });
    if (peanutDish) {
      await addGroupOrderItem(ctx.db, grp.code, {
        member_name: 'Asha',
        member_diet: 'veg',
        member_allergens: ['peanut'],
        dish_id: peanutDish.id,
        quantity: 1,
      });
    }

    // Non-host cannot import
    await expect(
      importGroupToHostCart(ctx.db, grp.code, other.profile),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 });

    // Host import enforces group allergen intersection (skips peanut dish for Asha)
    const imp = await importGroupToHostCart(ctx.db, grp.code, host.profile);
    expect(imp.imported_count).toBe(1);
    expect(imp.status).toBe('IMPORTED');
    if (peanutDish) {
      const skippedPeanut = imp.skipped.find((s) => s.dish_id === peanutDish.id);
      expect(skippedPeanut).toBeDefined();
      expect(skippedPeanut?.reason).toContain('Asha');
      expect(skippedPeanut?.reason).not.toContain('[object Object]');
    }

    // Expired group rejects additions
    const expGrp = await createGroupOrder(ctx.db, host.profile, {
      restaurant_id: 'R001',
    });
    await ctx.db
      .update(groupOrders)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(groupOrders.id, expGrp.id));
    await expect(
      addGroupOrderItem(ctx.db, expGrp.code, {
        member_name: 'Late',
        member_diet: 'veg',
        member_allergens: [],
        dish_id: safeDish!.id,
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409 });
  });

  it('rejects cross-city addToCart, updateCartItem, and createGroupOrder with CITY_MISMATCH', async () => {
    const blrUser = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    // D0226 is from R010 (Hyderabad) — veg and zero allergens, so ONLY CITY_MISMATCH blocks it
    await expect(
      addToCart(ctx.db, blrUser.profile, { dish_id: 'D0226', quantity: 1 }, 'mcp'),
    ).rejects.toMatchObject({ code: 'CITY_MISMATCH', httpStatus: 422 });

    // Cross-city group creation is also blocked
    await expect(
      createGroupOrder(ctx.db, blrUser.profile, { restaurant_id: 'R010', title: 'Bad City' }),
    ).rejects.toMatchObject({ code: 'CITY_MISMATCH', httpStatus: 422 });

    // Add valid Bengaluru dish, then switch user city to Mumbai -> updateCartItem must reject with CITY_MISMATCH
    await addToCart(ctx.db, blrUser.profile, { dish_id: 'D0001', quantity: 1 }, 'mcp');
    const movedProfile = { ...blrUser.profile, city: 'Mumbai' };
    await expect(
      updateCartItem(ctx.db, movedProfile, 'D0001', 2, 'mcp'),
    ).rejects.toMatchObject({ code: 'CITY_MISMATCH', httpStatus: 422 });

    const [audit] = await ctx.db
      .select()
      .from(policyAuditEvents)
      .where(
        and(
          eq(policyAuditEvents.userId, blrUser.profile.id),
          eq(policyAuditEvents.eventType, 'CITY_MISMATCH_BLOCKED'),
        ),
      );
    expect(audit).toBeDefined();
  });

  it('cleans up stale eval users even when they have placed orders', async () => {
    const oldUser = await createEvalToken(
      ctx.db,
      { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 },
      new Date(Date.now() - 72 * 3_600_000),
    );
    await addToCart(ctx.db, oldUser.profile, { dish_id: 'D0001', quantity: 1 }, 'mcp');
    const prev = await previewOrder(ctx.db, oldUser.profile, 'mcp');
    await placeOrder(ctx.db, oldUser.profile, { confirmation_id: prev.confirmation_id }, 'mcp');

    // Minting a new eval token triggers opportunistic cleanup of >48h eval users
    await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });

    const [remaining] = await ctx.db
      .select()
      .from(users)
      .where(eq(users.id, oldUser.profile.id));
    expect(remaining).toBeUndefined();
  });

  it('keeps place_order replay blocked 409 while returning existing_order_id recovery details', async () => {
    const u = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    await addToCart(ctx.db, u.profile, { dish_id: 'D0001', quantity: 1 }, 'mcp');
    const prev = await previewOrder(ctx.db, u.profile, 'mcp');
    const placed = await placeOrder(ctx.db, u.profile, { confirmation_id: prev.confirmation_id }, 'mcp');

    let caught: unknown;
    try {
      await placeOrder(ctx.db, u.profile, { confirmation_id: prev.confirmation_id }, 'mcp');
    } catch (err) {
      caught = err;
    }
    expect(caught).toMatchObject({
      code: 'CONFIRMATION_ALREADY_USED',
      httpStatus: 409,
      details: {
        existing_order_id: placed.order_id,
        idempotent_recovery_tool: 'track_order',
      },
    });
  });

  it('computes accurate per-person bill split totals on group orders', async () => {
    const host = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });
    const grp = await createGroupOrder(ctx.db, host.profile, {
      restaurant_id: 'R001',
      title: 'Split Test',
    });
    await addGroupOrderItem(ctx.db, grp.code, {
      member_name: 'Asha',
      member_diet: 'veg',
      member_allergens: [],
      dish_id: 'D0001',
      quantity: 2,
    });
    await addGroupOrderItem(ctx.db, grp.code, {
      member_name: 'Kabir',
      member_diet: 'veg',
      member_allergens: [],
      dish_id: 'D0001',
      quantity: 1,
    });
    const detail = await getGroupOrderByCode(ctx.db, grp.code);
    const asha = detail.member_totals.find((m) => m.member_name === 'Asha');
    const kabir = detail.member_totals.find((m) => m.member_name === 'Kabir');
    expect(asha?.item_count).toBe(2);
    expect(kabir?.item_count).toBe(1);
    expect((asha?.subtotal_inr ?? 0) + (kabir?.subtotal_inr ?? 0)).toBe(detail.total_inr);
    expect(detail.grand_total_inr).toBe(detail.total_inr + detail.delivery_fee_inr);
  });
});
