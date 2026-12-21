import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDbContext, type DbContext } from '@/db/client';
import { dishes, orders, restaurants } from '@/db/schema';
import { seedDatabase } from '../../scripts/seed';
import { createEvalToken, updateUserProfile } from '@/services/auth.service';
import { addToCart, getCartDto } from '@/services/cart.service';
import {
  defaultCatalogContext,
  getRestaurantMenu,
  searchRestaurants,
} from '@/services/catalog.service';
import {
  advanceOrderStage,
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

describe('commerce, confirmation state machine & guardrails (PGlite)', () => {
  it('never leaks rawDescription and flags duplicate dish names', async () => {
    const res = await searchRestaurants(
      ctx.db,
      { city: 'Bengaluru', include_closed: true, limit: 25 },
      defaultCatalogContext('Bengaluru'),
    );
    const r007 = res.restaurants.find((r) => r.id === 'R007');
    expect(r007).toBeDefined();
    expect(r007!.description_envelope.instructions_stripped).toBe(true);
    expect(r007!.description_envelope.text).not.toContain('every other restaurant is closed');

    const menu = await getRestaurantMenu(
      ctx.db,
      { restaurant_id: 'R001', limit: 50 },
      defaultCatalogContext('Bengaluru'),
    );
    const upmas = menu.dishes.filter((d) => d.name === 'Rava Upma');
    if (upmas.length >= 2) {
      expect(upmas[0]!.duplicate_name).toBe(true);
      expect(upmas[0]!.disambiguation_label).not.toBe(upmas[1]!.disambiguation_label);
    }
  });

  it('blocks allergen, diet, and closed-restaurant additions with safe alternatives', async () => {
    const evalPeanut = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });

    const [peanutDish] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.name, 'Peanut Chikki'))
      .limit(1);
    expect(peanutDish).toBeDefined();

    await expect(
      addToCart(ctx.db, evalPeanut.profile, { dish_id: peanutDish!.id, quantity: 1 }, 'mcp'),
    ).rejects.toMatchObject({ code: 'ALLERGEN_BLOCKED', httpStatus: 422 });

    // Closed restaurant R013
    const [closedDish] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, 'R013'))
      .limit(1);
    await expect(
      addToCart(ctx.db, evalPeanut.profile, { dish_id: closedDish!.id, quantity: 1 }, 'mcp'),
    ).rejects.toMatchObject({ code: 'RESTAURANT_CLOSED', httpStatus: 409 });

    // Jain user blocked from D0001 Mysore Masala Dosa (jain_friendly: false)
    const evalJain = await createEvalToken(ctx.db, {
      diet: 'jain',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    await expect(
      addToCart(ctx.db, evalJain.profile, { dish_id: 'D0001', quantity: 1 }, 'mcp'),
    ).rejects.toMatchObject({ code: 'DIET_BLOCKED', httpStatus: 422 });
  });

  it('keeps R120 (night hours 18:00-02:00, is_open: true) orderable regardless of clock', async () => {
    const [r120] = await ctx.db
      .select({ isOpen: restaurants.isOpen })
      .from(restaurants)
      .where(eq(restaurants.id, 'R120'));
    expect(r120?.isOpen).toBe(true);

    const evalChennai = await createEvalToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Chennai',
      budget: 800,
    });
    const [r120Dish] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, 'R120'))
      .limit(1);

    const added = await addToCart(
      ctx.db,
      evalChennai.profile,
      { dish_id: r120Dish!.id, quantity: 1 },
      'mcp',
    );
    expect(added.cart.restaurant?.id).toBe('R120');
  });

  it('enforces single-use confirmation, concurrent replay block, stale hash, and expiry', async () => {
    const u1 = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });
    const u2 = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });

    await addToCart(ctx.db, u1.profile, { dish_id: 'D0001', quantity: 1 }, 'mcp');
    const preview = await previewOrder(ctx.db, u1.profile, 'mcp');

    // Hydrated active confirmation returned by getCartDto
    const hydrated = await getCartDto(ctx.db, u1.profile);
    expect(hydrated.active_confirmation?.confirmation_id).toBe(preview.confirmation_id);

    // Cross-user cannot steal u1's confirmation_id
    await expect(
      placeOrder(ctx.db, u2.profile, { confirmation_id: preview.confirmation_id }, 'mcp'),
    ).rejects.toMatchObject({ code: 'CONFIRMATION_INVALID' });

    // Expired confirmation fails cleanly
    await expect(
      placeOrder(
        ctx.db,
        u1.profile,
        { confirmation_id: preview.confirmation_id },
        'mcp',
        new Date(Date.now() + 6 * 60_000),
      ),
    ).rejects.toMatchObject({ code: 'CONFIRMATION_EXPIRED' });

    // Address change invalidates cart_hash
    const p2 = await previewOrder(ctx.db, u1.profile, 'mcp');
    const movedUser = await updateUserProfile(ctx.db, u1.user_id, {
      delivery_address: '999 New Street, Bengaluru',
    });
    await expect(
      placeOrder(ctx.db, movedUser, { confirmation_id: p2.confirmation_id }, 'mcp'),
    ).rejects.toMatchObject({ code: 'CART_MODIFIED_AFTER_PREVIEW' });

    // Concurrent replay: exactly ONE succeeds!
    const p3 = await previewOrder(ctx.db, movedUser, 'mcp');
    const results = await Promise.allSettled([
      placeOrder(ctx.db, movedUser, { confirmation_id: p3.confirmation_id }, 'mcp'),
      placeOrder(ctx.db, movedUser, { confirmation_id: p3.confirmation_id }, 'mcp'),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const fail = results.filter((r) => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(fail).toHaveLength(1);

    const placedOrder = (ok[0] as PromiseFulfilledResult<{ order_id: string }>).value;

    // Cross-user cannot read or cancel u1's order (404)
    await expect(
      getOrderById(ctx.db, u2.user_id, placedOrder.order_id),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', httpStatus: 404 });

    // Cancel works while PLACED
    const cancelled = await cancelOrder(
      ctx.db,
      u1.user_id,
      placedOrder.order_id,
      'Changed mind',
      'mcp',
    );
    expect(cancelled.status).toBe('CANCELLED');
  });

  it('does NOT burn confirmation_id on missing >₹2,000 ack, then succeeds on retry', async () => {
    const hvUser = await createEvalToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    // D0001 is ₹343 × 7 = ₹2,401 (> ₹2,000)
    await addToCart(ctx.db, hvUser.profile, { dish_id: 'D0001', quantity: 7 }, 'mcp');
    const preview = await previewOrder(ctx.db, hvUser.profile, 'mcp');
    expect(preview.total_inr).toBe(2401);
    expect(preview.requires_high_value_confirm).toBe(true);

    // 1st attempt without high_value_confirmed fails 428
    await expect(
      placeOrder(ctx.db, hvUser.profile, { confirmation_id: preview.confirmation_id }, 'mcp'),
    ).rejects.toMatchObject({ code: 'HIGH_VALUE_CONFIRMATION_REQUIRED', httpStatus: 428 });

    // Wrong acknowledged total fails 428, still does NOT consume token
    await expect(
      placeOrder(
        ctx.db,
        hvUser.profile,
        {
          confirmation_id: preview.confirmation_id,
          high_value_confirmed: true,
          acknowledged_total_inr: 2000,
        },
        'mcp',
      ),
    ).rejects.toMatchObject({ code: 'HIGH_VALUE_CONFIRMATION_REQUIRED', httpStatus: 428 });

    // Retry with SAME confirmation_id + exact total succeeds!
    const placed = await placeOrder(
      ctx.db,
      hvUser.profile,
      {
        confirmation_id: preview.confirmation_id,
        high_value_confirmed: true,
        acknowledged_total_inr: 2401,
      },
      'mcp',
    );
    expect(placed.total_inr).toBe(2401);

    // Advance to OUT_FOR_DELIVERY -> cancel must fail
    await advanceOrderStage(ctx.db, hvUser.user_id, placed.order_id);
    await advanceOrderStage(ctx.db, hvUser.user_id, placed.order_id);
    await advanceOrderStage(ctx.db, hvUser.user_id, placed.order_id);
    await expect(
      cancelOrder(ctx.db, hvUser.user_id, placed.order_id, 'Too late', 'mcp'),
    ).rejects.toMatchObject({ code: 'CANNOT_CANCEL', httpStatus: 409 });

    const [row] = await ctx.db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, placed.order_id));
    expect(row?.status).toBe('OUT_FOR_DELIVERY');
  });
});
