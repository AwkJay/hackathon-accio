import fs from 'node:fs';
import path from 'node:path';
import { count, eq } from 'drizzle-orm';
import { createDbContext, isRemotePostgresUrl, type AppDatabase } from '@/db/client';
import {
  confirmations,
  dishes,
  orderEvents,
  orders,
  policyAuditEvents,
  restaurants,
  users,
} from '@/db/schema';
import { getCityCentroid } from '@/core/eta/eta';
import { sanitizeMerchantDescription } from '@/core/policy/injection-filter';
import { computeCartHash } from '@/core/policy/safety';
import { hashPassword } from '@/lib/crypto';

// REQ:M1
// REQ:M2
// REQ:M5
interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export async function seedDatabase(db: AppDatabase) {
  const dataDir = path.resolve(process.cwd(), 'twiggy_genie_v1');
  const rawRestaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf-8'),
  );
  const rawDishes: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf-8'),
  );

  let injectionsFlagged = 0;

  for (const r of rawRestaurants) {
    const sanitized = sanitizeMerchantDescription(r.description);
    if (sanitized.injectionDetected) {
      injectionsFlagged += 1;
    }

    await db
      .insert(restaurants)
      .values({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        rawDescription: r.description,
        safeDescription: sanitized.safeText,
        injectionDetected: sanitized.injectionDetected,
        injectionTags: sanitized.tags,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      })
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          rawDescription: r.description,
          safeDescription: sanitized.safeText,
          injectionDetected: sanitized.injectionDetected,
          injectionTags: sanitized.tags,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        },
      });

    if (sanitized.injectionDetected) {
      const auditId = `aud_seed_inj_${r.id}`;
      await db
        .insert(policyAuditEvents)
        .values({
          id: auditId,
          userId: null,
          source: 'seed',
          eventType: 'INJECTION_SANITIZED',
          toolName: 'seed',
          targetId: r.id,
          detailsJson: {
            restaurant_name: r.name,
            city: r.city,
            tags: sanitized.tags,
            redacted_count: sanitized.redactedCount,
            safe_preview: sanitized.safeText,
          },
        })
        .onConflictDoNothing({ target: policyAuditEvents.id });
    }
  }

  // Batch dish upserts for fast seeding over remote Postgres
  const batchSize = 150;
  for (let i = 0; i < rawDishes.length; i += batchSize) {
    const chunk = rawDishes.slice(i, i + batchSize);
    await Promise.all(
      chunk.map((d) =>
        db
          .insert(dishes)
          .values({
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            priceInr: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
          })
          .onConflictDoUpdate({
            target: dishes.id,
            set: {
              restaurantId: d.restaurant_id,
              name: d.name,
              vegType: d.veg_type,
              jainFriendly: d.jain_friendly,
              spiceLevel: d.spice_level,
              allergens: d.allergens,
              priceInr: d.price,
              prepMinutes: d.prep_minutes,
              rating: d.rating,
            },
          }),
      ),
    );
  }

  // Seed 3 demo users documented in README & login quick-fill buttons
  const demoPasswordHash = await hashPassword('TwiggyDemo!2026');
  const demoAccounts = [
    {
      id: 'usr_demo_priya',
      email: 'priya@twiggy.demo',
      name: 'Priya Sharma',
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      deliveryAddress: '14 Church Street, Shanthala Nagar, Bengaluru',
      defaultBudgetInr: 500,
    },
    {
      id: 'usr_demo_arjun',
      email: 'arjun@twiggy.demo',
      name: 'Arjun Mehta',
      diet: 'jain',
      allergens: ['gluten'],
      city: 'Mumbai',
      deliveryAddress: '28 Pali Hill, Bandra West, Mumbai',
      defaultBudgetInr: 600,
    },
    {
      id: 'usr_demo_meera',
      email: 'meera@twiggy.demo',
      name: 'Meera Iyer',
      diet: 'nonveg',
      allergens: ['shellfish'],
      city: 'Chennai',
      deliveryAddress: '7 Khader Nawaz Khan Road, Nungambakkam, Chennai',
      defaultBudgetInr: 800,
    },
  ];

  for (const acc of demoAccounts) {
    const centroid = getCityCentroid(acc.city);
    await db
      .insert(users)
      .values({
        id: acc.id,
        email: acc.email,
        passwordHash: demoPasswordHash,
        name: acc.name,
        isEval: false,
        diet: acc.diet,
        allergens: acc.allergens,
        city: acc.city,
        deliveryAddress: acc.deliveryAddress,
        lat: centroid.lat,
        lng: centroid.lng,
        defaultBudgetInr: acc.defaultBudgetInr,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: acc.email,
          passwordHash: demoPasswordHash,
          name: acc.name,
          diet: acc.diet,
          allergens: acc.allergens,
          city: acc.city,
          deliveryAddress: acc.deliveryAddress,
          lat: centroid.lat,
          lng: centroid.lng,
          defaultBudgetInr: acc.defaultBudgetInr,
        },
      });
  }

  // Seed 3 delivered historical orders for Priya so G2 "Your usual?" works immediately!
  const priyaOrders = [
    {
      orderId: 'ORD-DEMO-1001',
      confirmationId: 'cfm_demo_1001',
      daysAgo: 9,
      dishId: 'D0001',
    },
    {
      orderId: 'ORD-DEMO-1002',
      confirmationId: 'cfm_demo_1002',
      daysAgo: 5,
      dishId: 'D0001',
    },
    {
      orderId: 'ORD-DEMO-1003',
      confirmationId: 'cfm_demo_1003',
      daysAgo: 2,
      dishId: 'D0006', // Medu Vada (veg, jain_friendly, zero allergens — safe for Priya!)
    },
  ];

  const priya = demoAccounts[0]!;
  for (const hist of priyaOrders) {
    const [existingOrder] = await db
      .select({ id: orders.id, itemsJson: orders.itemsJson })
      .from(orders)
      .where(eq(orders.id, hist.orderId));
    if (existingOrder) {
      // Heal stale seeded ORD-DEMO-1003 if an earlier DB still stored nonveg D0002 for veg Priya
      if (
        hist.orderId === 'ORD-DEMO-1003' &&
        existingOrder.itemsJson.some((i) => i.dish_id === 'D0002')
      ) {
        const [safeDish] = await db
          .select()
          .from(dishes)
          .where(eq(dishes.id, hist.dishId));
        if (safeDish) {
          const subtotalInr = safeDish.priceInr;
          const deliveryFeeInr = subtotalInr >= 250 ? 0 : 25;
          await db
            .update(orders)
            .set({
              itemsJson: [
                {
                  dish_id: safeDish.id,
                  name: safeDish.name,
                  quantity: 1,
                  unit_price_inr: safeDish.priceInr,
                  line_total_inr: safeDish.priceInr,
                  veg_type: safeDish.vegType as 'veg' | 'egg' | 'nonveg',
                  jain_friendly: safeDish.jainFriendly,
                  allergens: safeDish.allergens,
                  prep_minutes: safeDish.prepMinutes,
                },
              ],
              subtotalInr,
              deliveryFeeInr,
              totalInr: subtotalInr + deliveryFeeInr,
            })
            .where(eq(orders.id, hist.orderId));
        }
      }
      continue;
    }

    const [dish] = await db
      .select()
      .from(dishes)
      .where(eq(dishes.id, hist.dishId));
    if (!dish) continue;

    const placedAt = new Date(Date.now() - hist.daysAgo * 86_400_000);
    const deliveredAt = new Date(placedAt.getTime() + 120_000);
    const subtotalInr = dish.priceInr;
    const deliveryFeeInr = subtotalInr >= 250 ? 0 : 25;
    const totalInr = subtotalInr + deliveryFeeInr;
    const items = [
      {
        dish_id: dish.id,
        name: dish.name,
        quantity: 1,
        unit_price_inr: dish.priceInr,
        line_total_inr: dish.priceInr,
        veg_type: dish.vegType as 'veg' | 'egg' | 'nonveg',
        jain_friendly: dish.jainFriendly,
        allergens: dish.allergens,
        prep_minutes: dish.prepMinutes,
      },
    ];
    const cartHash = computeCartHash({
      userId: priya.id,
      restaurantId: dish.restaurantId,
      deliveryAddress: priya.deliveryAddress,
      items: [{ dishId: dish.id, quantity: 1, unitPriceInr: dish.priceInr }],
    });

    await db
      .insert(confirmations)
      .values({
        id: hist.confirmationId,
        userId: priya.id,
        restaurantId: dish.restaurantId,
        cartSnapshotJson: items,
        cartHash,
        subtotalInr,
        deliveryFeeInr,
        totalInr,
        etaMinutes: 22,
        deliveryAddress: priya.deliveryAddress,
        requiresHighValueConfirm: false,
        state: 'CONSUMED',
        expiresAt: placedAt,
        consumedAt: placedAt,
        createdAt: placedAt,
      })
      .onConflictDoNothing({ target: confirmations.id });

    await db
      .insert(orders)
      .values({
        id: hist.orderId,
        userId: priya.id,
        restaurantId: dish.restaurantId,
        confirmationId: hist.confirmationId,
        status: 'DELIVERED',
        itemsJson: items,
        subtotalInr,
        deliveryFeeInr,
        totalInr,
        deliveryAddress: priya.deliveryAddress,
        etaMinutes: 22,
        speedFactor: 1.0,
        placedAt,
        deliveredAt,
      })
      .onConflictDoNothing({ target: orders.id });

    await db
      .insert(orderEvents)
      .values([
        {
          id: `evt_${hist.orderId}_placed`,
          orderId: hist.orderId,
          status: 'PLACED',
          note: 'Order sent to restaurant',
          occurredAt: placedAt,
        },
        {
          id: `evt_${hist.orderId}_delivered`,
          orderId: hist.orderId,
          status: 'DELIVERED',
          note: 'Order delivered — enjoy!',
          occurredAt: deliveredAt,
        },
      ])
      .onConflictDoNothing({ target: orderEvents.id });
  }

  const [restCount] = await db.select({ value: count() }).from(restaurants);
  const [dishCount] = await db.select({ value: count() }).from(dishes);
  const [injCount] = await db
    .select({ value: count() })
    .from(restaurants)
    .where(eq(restaurants.injectionDetected, true));

  return {
    restaurants: restCount?.value ?? 0,
    dishes: dishCount?.value ?? 0,
    injectionsFlagged: injCount?.value ?? injectionsFlagged,
  };
}

// Run when invoked directly via tsx scripts/seed.ts
const isDirectRun = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirectRun) {
  const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  const enableRls = isRemotePostgresUrl(url);
  createDbContext({ databaseUrl: url, autoMigrate: true, enableRls })
    .then(async (ctx) => {
      const summary = await seedDatabase(ctx.db);
      console.log(
        `[seed] dialect=${ctx.dialect} restaurants=${summary.restaurants} dishes=${summary.dishes} injections_flagged=${summary.injectionsFlagged}`,
      );
      await ctx.close();
    })
    .catch((err) => {
      console.error('[seed] failed:', err);
      process.exit(1);
    });
}
