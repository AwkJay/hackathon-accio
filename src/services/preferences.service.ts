import { desc, eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { orders, restaurants } from '@/db/schema';

// REQ:G2
export async function getUserPreferences(db: AppDatabase, userId: string) {
  const histOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(50);

  if (histOrders.length === 0) {
    return {
      total_orders: 0,
      favorite_restaurants: [],
      top_dishes: [],
      usual: null,
    };
  }

  const restIds = Array.from(new Set(histOrders.map((o) => o.restaurantId)));
  const restRows = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      cuisine: restaurants.cuisine,
      isOpen: restaurants.isOpen,
    })
    .from(restaurants)
    .where(inArray(restaurants.id, restIds));
  const restMap = new Map(restRows.map((r) => [r.id, r]));

  const restCounts = new Map<string, number>();
  const dishCounts = new Map<
    string,
    { dish_id: string; name: string; restaurant_id: string; count: number; last_price_inr: number }
  >();

  for (const o of histOrders) {
    if (o.status === 'CANCELLED') continue;
    restCounts.set(o.restaurantId, (restCounts.get(o.restaurantId) ?? 0) + 1);
    for (const item of o.itemsJson) {
      const existing = dishCounts.get(item.dish_id);
      if (existing) {
        existing.count += item.quantity;
      } else {
        dishCounts.set(item.dish_id, {
          dish_id: item.dish_id,
          name: item.name,
          restaurant_id: o.restaurantId,
          count: item.quantity,
          last_price_inr: item.unit_price_inr,
        });
      }
    }
  }

  const favoriteRestaurants = Array.from(restCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id, orderCount]) => {
      const r = restMap.get(id);
      return {
        restaurant_id: id,
        name: r?.name ?? id,
        cuisine: r?.cuisine ?? 'Unknown',
        is_open: r?.isOpen ?? true,
        order_count: orderCount,
      };
    });

  const topDishes = Array.from(dishCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((d) => ({
      ...d,
      restaurant_name: restMap.get(d.restaurant_id)?.name ?? d.restaurant_id,
    }));

  const usual = topDishes[0]
    ? {
        dish_id: topDishes[0].dish_id,
        dish_name: topDishes[0].name,
        restaurant_id: topDishes[0].restaurant_id,
        restaurant_name: topDishes[0].restaurant_name,
        price_inr: topDishes[0].last_price_inr,
        order_count: topDishes[0].count,
        prompt: `Order my usual ${topDishes[0].name} from ${topDishes[0].restaurant_name}`,
      }
    : null;

  return {
    total_orders: histOrders.filter((o) => o.status !== 'CANCELLED').length,
    favorite_restaurants: favoriteRestaurants,
    top_dishes: topDishes,
    usual,
  };
}
