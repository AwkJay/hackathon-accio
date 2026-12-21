import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import {
  dishes,
  groupOrderItems,
  groupOrders,
  restaurants,
} from '@/db/schema';
import { DomainError } from '@/core/errors';
import {
  checkDishForGroup,
  computeGroupAllergenIntersection,
} from '@/core/group/intersection';
import type { Diet, VegType } from '@/core/policy/normalize';
import { checkRestaurantOrderable } from '@/core/policy/safety';
import { generateId, generateShortCode } from '@/lib/crypto';
import type { SafeUserProfile } from '@/services/auth.service';
import { addToCart } from '@/services/cart.service';

// REQ:BONUS.GROUP
const GROUP_TTL_MS = 6 * 3_600_000;

export async function createGroupOrder(
  db: AppDatabase,
  host: SafeUserProfile,
  input: { restaurant_id: string; title?: string },
) {
  const [rest] = await db
    .select()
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
    total_inr: totalInr,
    requires_high_value_confirm: totalInr > 2000,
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

  // Upsert participant into group's policy list
  const exists = group.participantsJson.some(
    (p) => p.name.toLowerCase() === input.member_name.toLowerCase(),
  );
  if (!exists) {
    await db
      .update(groupOrders)
      .set({
        participantsJson: [
          ...group.participantsJson,
          {
            name: input.member_name,
            diet: input.member_diet,
            allergens: input.member_allergens,
            joined_at: new Date().toISOString(),
          },
        ],
      })
      .where(eq(groupOrders.id, group.id));
  }

  await db.insert(groupOrderItems).values({
    id: generateId('gpi', 8),
    groupOrderId: group.id,
    memberName: input.member_name,
    memberDiet: input.member_diet,
    memberAllergens: input.member_allergens,
    dishId: dish.id,
    quantity: input.quantity,
  });

  return getGroupOrderByCode(db, group.code);
}

export async function importGroupToHostCart(
  db: AppDatabase,
  code: string,
  host: SafeUserProfile,
) {
  const group = await getGroupOrderByCode(db, code);
  const imported: string[] = [];
  const skipped: Array<{ dish_id: string; name: string; reason: string }> = [];

  for (const item of group.items) {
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

  return {
    imported_count: imported.length,
    skipped,
    group_total_inr: group.total_inr,
  };
}
