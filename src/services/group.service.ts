import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import {
  dishes,
  groupOrderItems,
  groupOrders,
  restaurants,
} from '@/db/schema';
import { DomainError } from '@/core/errors';
import { calculateDeliveryFeeInr } from '@/core/eta/eta';
import {
  checkDishForGroup,
  computeGroupAllergenIntersection,
} from '@/core/group/intersection';
import type { Diet, VegType } from '@/core/policy/normalize';
import { checkCityMatch, checkRestaurantOrderable } from '@/core/policy/safety';
import { generateId, generateShortCode } from '@/lib/crypto';
import type { SafeUserProfile } from '@/services/auth.service';
import { addToCart } from '@/services/cart.service';

// REQ:BONUS.GROUP
const GROUP_TTL_MS = 6 * 3_600_000;

const DIET_STRICTNESS: Record<Diet, number> = {
  jain: 3,
  veg: 2,
  eggetarian: 1,
  nonveg: 0,
};

function mergeStricterDiet(a: Diet, b: Diet): Diet {
  return DIET_STRICTNESS[b] > DIET_STRICTNESS[a] ? b : a;
}

const MAX_GROUP_PARTICIPANTS = 20;
const MAX_GROUP_ITEMS = 40;

export async function createGroupOrder(
  db: AppDatabase,
  host: SafeUserProfile,
  input: { restaurant_id: string; title?: string },
) {
  const [rest] = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      isOpen: restaurants.isOpen,
    })
    .from(restaurants)
    .where(eq(restaurants.id, input.restaurant_id.trim()));
  if (!rest) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: `Restaurant "${input.restaurant_id}" was not found.`,
    });
  }
  const openCheck = checkRestaurantOrderable(rest);
  if (!openCheck.ok) {
    throw new DomainError({
      code: 'RESTAURANT_CLOSED',
      httpStatus: 409,
      message: openCheck.reason!,
    });
  }
  const cityCheck = checkCityMatch(rest, host.city);
  if (!cityCheck.ok) {
    throw new DomainError({
      code: 'CITY_MISMATCH',
      httpStatus: 422,
      message: cityCheck.reason!,
      violatedConstraints: ['CITY_MISMATCH'],
    });
  }

  const id = generateId('grp', 8);
  const code = generateShortCode(8);
  const expiresAt = new Date(Date.now() + GROUP_TTL_MS);

  await db.insert(groupOrders).values({
    id,
    code,
    title: input.title || `${host.name}'s Group Order`,
    hostUserId: host.id,
    city: rest.city,
    restaurantId: rest.id,
    status: 'OPEN',
    participantsJson: [
      {
        name: host.name,
        diet: host.diet,
        allergens: host.allergens,
        joined_at: new Date().toISOString(),
      },
    ],
    expiresAt,
  });

  return getGroupOrderByCode(db, code);
}

export async function getGroupOrderByCode(db: AppDatabase, code: string) {
  const [group] = await db
    .select()
    .from(groupOrders)
    .where(eq(groupOrders.code, code.trim().toUpperCase()));
  if (!group) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: `Group order "${code}" not found.`,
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
    .where(eq(restaurants.id, group.restaurantId));

  const lines = await db
    .select({ item: groupOrderItems, dish: dishes })
    .from(groupOrderItems)
    .innerJoin(dishes, eq(groupOrderItems.dishId, dishes.id))
    .where(eq(groupOrderItems.groupOrderId, group.id));

  const memberPolicies = group.participantsJson.map((p) => ({
    name: p.name,
    diet: p.diet as Diet,
    allergens: p.allergens,
  }));

  const intersection = computeGroupAllergenIntersection(memberPolicies);

  const enrichedItems = lines.map(({ item, dish }) => {
    const check = checkDishForGroup(
      {
        id: dish.id,
        name: dish.name,
        vegType: dish.vegType as VegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
      },
      memberPolicies,
    );
    return {
      id: item.id,
      member_name: item.memberName,
      dish_id: dish.id,
      dish_name: dish.name,
      quantity: item.quantity,
      unit_price_inr: dish.priceInr,
      line_total_inr: dish.priceInr * item.quantity,
      allergens: dish.allergens,
      veg_type: dish.vegType as VegType,
      safe_for_everyone: check.safeForEveryone,
      conflicting_members: check.conflictingMembers,
    };
  });

  const totalInr = enrichedItems.reduce((sum, i) => sum + i.line_total_inr, 0);
  const deliveryFeeInr = enrichedItems.length > 0 ? calculateDeliveryFeeInr(totalInr) : 0;
  const grandTotalInr = totalInr + deliveryFeeInr;

  const memberSubtotalMap = new Map<
    string,
    { member_name: string; diet: string; item_count: number; subtotal_inr: number }
  >();
  for (const p of group.participantsJson) {
    memberSubtotalMap.set(p.name.toLowerCase(), {
      member_name: p.name,
      diet: p.diet,
      item_count: 0,
      subtotal_inr: 0,
    });
  }
  for (const item of enrichedItems) {
    const key = item.member_name.toLowerCase();
    const existing = memberSubtotalMap.get(key) ?? {
      member_name: item.member_name,
      diet: 'veg',
      item_count: 0,
      subtotal_inr: 0,
    };
    existing.item_count += item.quantity;
    existing.subtotal_inr += item.line_total_inr;
    memberSubtotalMap.set(key, existing);
  }
  const memberTotals = Array.from(memberSubtotalMap.values())
    .sort((a, b) => b.subtotal_inr - a.subtotal_inr || a.member_name.localeCompare(b.member_name))
    .map((m) => ({
      ...m,
      share_of_subtotal_pct: totalInr > 0 ? Math.round((m.subtotal_inr / totalInr) * 100) : 0,
    }));

  return {
    id: group.id,
    code: group.code,
    title: group.title,
    city: group.city,
    status: group.status,
    restaurant: rest ?? null,
    participants: group.participantsJson,
    intersection,
    items: enrichedItems,
    member_totals: memberTotals,
    delivery_fee_inr: deliveryFeeInr,
    grand_total_inr: grandTotalInr,
    total_inr: totalInr,
    requires_high_value_confirm: grandTotalInr > 2000,
    expires_at: group.expiresAt.toISOString(),
  };
}

export async function addGroupOrderItem(
  db: AppDatabase,
  code: string,
  input: {
    member_name: string;
    member_diet: Diet;
    member_allergens: string[];
    dish_id: string;
    quantity: number;
  },
) {
  const [group] = await db
    .select()
    .from(groupOrders)
    .where(eq(groupOrders.code, code.trim().toUpperCase()));
  if (!group || group.status !== 'OPEN') {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: 'Open group order not found.',
    });
  }
  if (group.expiresAt.getTime() <= Date.now()) {
    throw new DomainError({
      code: 'CONFLICT',
      httpStatus: 409,
      message: 'This group order link has expired.',
    });
  }

  const [rest] = await db
    .select({ id: restaurants.id, name: restaurants.name, isOpen: restaurants.isOpen })
    .from(restaurants)
    .where(eq(restaurants.id, group.restaurantId));
  if (!rest) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: 'Group restaurant not found.',
    });
  }
  const openCheck = checkRestaurantOrderable(rest);
  if (!openCheck.ok) {
    throw new DomainError({
      code: 'RESTAURANT_CLOSED',
      httpStatus: 409,
      message: openCheck.reason!,
    });
  }

  const [dish] = await db
    .select()
    .from(dishes)
    .where(and(eq(dishes.id, input.dish_id.trim()), eq(dishes.restaurantId, group.restaurantId)));
  if (!dish) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: 'Dish does not belong to this group order restaurant.',
    });
  }

  // Atomic transaction prevents lost updates when multiple friends join concurrently
  await db.transaction(async (tx) => {
    const txDb = tx as unknown as AppDatabase;
    const [lockedGroup] = await txDb
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.id, group.id))
      .for('update');
    const participants = lockedGroup?.participantsJson ?? group.participantsJson;
    const existingIdx = participants.findIndex(
      (p) => p.name.toLowerCase() === input.member_name.toLowerCase(),
    );
    if (existingIdx < 0 && participants.length >= MAX_GROUP_PARTICIPANTS) {
      throw new DomainError({
        code: 'CONFLICT',
        httpStatus: 409,
        message: `Group order reached maximum limit of ${MAX_GROUP_PARTICIPANTS} participants.`,
      });
    }
    const existingItemRows = await txDb
      .select({ id: groupOrderItems.id })
      .from(groupOrderItems)
      .where(eq(groupOrderItems.groupOrderId, group.id));
    if (existingItemRows.length >= MAX_GROUP_ITEMS) {
      throw new DomainError({
        code: 'CONFLICT',
        httpStatus: 409,
        message: `Group order reached maximum limit of ${MAX_GROUP_ITEMS} items.`,
      });
    }
    const nextParticipants =
      existingIdx >= 0
        ? participants.map((p, idx) => {
            if (idx !== existingIdx) return p;
            return {
              ...p,
              diet: mergeStricterDiet(p.diet as Diet, input.member_diet),
              allergens: Array.from(
                new Set([...p.allergens, ...input.member_allergens]),
              ).sort(),
            };
          })
        : [
            ...participants,
            {
              name: input.member_name,
              diet: input.member_diet,
              allergens: input.member_allergens,
              joined_at: new Date().toISOString(),
            },
          ];

    await txDb
      .update(groupOrders)
      .set({ participantsJson: nextParticipants })
      .where(eq(groupOrders.id, group.id));

    await txDb.insert(groupOrderItems).values({
      id: generateId('gpi', 8),
      groupOrderId: group.id,
      memberName: input.member_name,
      memberDiet: input.member_diet,
      memberAllergens: input.member_allergens,
      dishId: dish.id,
      quantity: input.quantity,
    });
  });

  return getGroupOrderByCode(db, group.code);
}

export async function importGroupToHostCart(
  db: AppDatabase,
  code: string,
  host: SafeUserProfile,
) {
  const [groupRow] = await db
    .select()
    .from(groupOrders)
    .where(eq(groupOrders.code, code.trim().toUpperCase()));
  if (!groupRow) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: `Group order "${code}" not found.`,
    });
  }
  if (groupRow.hostUserId !== host.id) {
    throw new DomainError({
      code: 'FORBIDDEN',
      httpStatus: 403,
      message: 'Only the group host can import this group order into a cart.',
    });
  }
  if (groupRow.status !== 'OPEN') {
    throw new DomainError({
      code: 'CONFLICT',
      httpStatus: 409,
      message: `Group order is already ${groupRow.status}.`,
    });
  }
  if (groupRow.expiresAt.getTime() <= Date.now()) {
    throw new DomainError({
      code: 'CONFLICT',
      httpStatus: 409,
      message: 'This group order link has expired.',
    });
  }

  const group = await getGroupOrderByCode(db, code);
  if (group.restaurant && !group.restaurant.isOpen) {
    throw new DomainError({
      code: 'RESTAURANT_CLOSED',
      httpStatus: 409,
      message: `${group.restaurant.name} is currently closed.`,
    });
  }

  const imported: string[] = [];
  const skipped: Array<{ dish_id: string; name: string; reason: string }> = [];

  for (const item of group.items) {
    // Enforce group-wide safety intersection before adding to host cart
    if (!item.safe_for_everyone) {
      skipped.push({
        dish_id: item.dish_id,
        name: item.dish_name,
        reason: `Unsafe for group member(s): ${item.conflicting_members
          .map((m) => (typeof m === 'string' ? m : m.name))
          .join(', ')}`,
      });
      continue;
    }
    try {
      await addToCart(
        db,
        host,
        {
          dish_id: item.dish_id,
          quantity: item.quantity,
          replace_cart_if_different_restaurant: imported.length === 0,
        },
        'rest',
      );
      imported.push(item.dish_id);
    } catch (err) {
      skipped.push({
        dish_id: item.dish_id,
        name: item.dish_name,
        reason: err instanceof Error ? err.message : 'Blocked by host safety guardrail',
      });
    }
  }

  if (imported.length > 0) {
    await db
      .update(groupOrders)
      .set({ status: 'IMPORTED' })
      .where(and(eq(groupOrders.id, group.id), eq(groupOrders.status, 'OPEN')));
  }

  return {
    imported_count: imported.length,
    skipped,
    group_total_inr: group.total_inr,
    status: imported.length > 0 ? 'IMPORTED' : group.status,
  };
}
