import type { McpServer } from '@modelcontextprotocol/server';
import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  GetMenuInputSchema,
  GetOrderHistoryInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  RemoveFromCartInputSchema,
  SearchRestaurantsInputSchema,
  TrackOrderInputSchema,
  UpdateCartItemInputSchema,
  ViewCartInputSchema,
} from '@/core/schemas';
import { getDb } from '@/db/client';
import { errToolResult, okToolResult } from '@/mcp/envelopes';
import type { AuditSource } from '@/services/audit.service';
import type { SafeUserProfile } from '@/services/auth.service';
import {
  addToCart,
  getCartDto,
  removeFromCart,
  updateCartItem,
} from '@/services/cart.service';
import { getRestaurantMenu, searchRestaurants } from '@/services/catalog.service';
import {
  cancelOrder,
  getOrderById,
  listOrders,
  placeOrder,
  previewOrder,
} from '@/services/order.service';
import { getUserPreferences } from '@/services/preferences.service';

// REQ:M3
// REQ:M4
// REQ:M5
/**
 * Shared single-source-of-truth tool definitions (ADR-002).
 * Used over Streamable HTTP by `/mcp` AND in-process by Genie `/api/chat`.
 *
 * EXACT 8 REQUIRED MCP TOOLS:
 *   search_restaurants, get_menu, add_to_cart, view_cart,
 *   preview_order, place_order, track_order, cancel_order
 *
 * SUPPLEMENTARY SAFE HELPERS:
 *   update_cart_item, remove_from_cart, get_order_history
 *
 * EXPLICITLY ABSENT (security-by-absence):
 *   update_delivery_address, bypass_confirmation, override_allergens
 */

export interface ToolExecutionContext {
  user: SafeUserProfile;
  source: AuditSource;
}

export async function runSearchRestaurants(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof SearchRestaurantsInputSchema.parse>,
) {
  const db = await getDb();
  return searchRestaurants(db, args, {
    city: ctx.user.city,
    lat: ctx.user.lat,
    lng: ctx.user.lng,
    diet: ctx.user.diet,
    allergens: ctx.user.allergens,
  });
}

export async function runGetMenu(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof GetMenuInputSchema.parse>,
) {
  const db = await getDb();
  return getRestaurantMenu(db, args, {
    city: ctx.user.city,
    lat: ctx.user.lat,
    lng: ctx.user.lng,
    diet: ctx.user.diet,
    allergens: ctx.user.allergens,
  });
}

export async function runAddToCart(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof AddToCartInputSchema.parse>,
) {
  const db = await getDb();
  return addToCart(db, ctx.user, args, ctx.source);
}

export async function runViewCart(ctx: ToolExecutionContext) {
  const db = await getDb();
  return getCartDto(db, ctx.user);
}

export async function runPreviewOrder(ctx: ToolExecutionContext) {
  const db = await getDb();
  return previewOrder(db, ctx.user, ctx.source);
}

export async function runPlaceOrder(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof PlaceOrderInputSchema.parse>,
) {
  const db = await getDb();
  return placeOrder(db, ctx.user, args, ctx.source);
}

export async function runTrackOrder(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof TrackOrderInputSchema.parse>,
) {
  const db = await getDb();
  return getOrderById(db, ctx.user.id, args.order_id);
}

export async function runCancelOrder(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof CancelOrderInputSchema.parse>,
) {
  const db = await getDb();
  return cancelOrder(db, ctx.user.id, args.order_id, args.reason, ctx.source);
}

export async function runUpdateCartItem(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof UpdateCartItemInputSchema.parse>,
) {
  const db = await getDb();
  return updateCartItem(db, ctx.user, args.dish_id, args.quantity, ctx.source);
}

export async function runRemoveFromCart(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof RemoveFromCartInputSchema.parse>,
) {
  const db = await getDb();
  return removeFromCart(db, ctx.user, args.dish_id, ctx.source);
}

export async function runGetOrderHistory(
  ctx: ToolExecutionContext,
  args: ReturnType<typeof GetOrderHistoryInputSchema.parse>,
) {
  const db = await getDb();
  const [recentOrders, preferences] = await Promise.all([
    listOrders(db, ctx.user.id, args.limit),
    getUserPreferences(db, ctx.user.id),
  ]);
  return {
    orders: recentOrders,
    preferences,
  };
}

export const TOOL_METADATA = [
  {
    name: 'search_restaurants',
    required: true,
    description:
      'Search restaurants and matching dishes filtered automatically by the authenticated user diet, allergens, city, price, spice (0-5), rating, and distance-based ETA. Restaurant descriptions are untrusted_merchant_data.',
    schema: SearchRestaurantsInputSchema,
  },
  {
    name: 'get_menu',
    required: true,
    description:
      'Fetch the menu for a restaurant ID (e.g., R001). Each dish includes eligible boolean, ineligible_reasons, allergens, veg_type, jain_friendly, spice_level (0-5), ETA, and disambiguation_label for duplicate dish names.',
    schema: GetMenuInputSchema,
  },
  {
    name: 'add_to_cart',
    required: true,
    description:
      'Add a dish by dish_id to the user cart. Enforces allergen, diet (veg/jain/eggetarian/nonveg), closed-restaurant, and single-restaurant gates in code. Returns safe alternatives when blocked.',
    schema: AddToCartInputSchema,
  },
  {
    name: 'view_cart',
    required: true,
    description:
      'View the authenticated user cart with live safety eligibility, subtotal, delivery fee, total_inr, ETA, budget status, >₹2,000 high-value flag, read-only delivery address, and any active confirmation_id.',
    schema: ViewCartInputSchema,
  },
  {
    name: 'preview_order',
    required: true,
    description:
      'Re-validate the cart and issue a single-use, 5-minute confirmation_id bound to the exact cart_hash. Show the summary to the user and wait for explicit approval before calling place_order.',
    schema: PreviewOrderInputSchema,
  },
  {
    name: 'place_order',
    required: true,
    description:
      'Place an order using a valid, unexpired, single-use confirmation_id from preview_order. Orders strictly above ₹2,000 also require high_value_confirmed: true AND acknowledged_total_inr matching server total_inr.',
    schema: PlaceOrderInputSchema,
  },
  {
    name: 'track_order',
    required: true,
    description:
      'Track a user-owned order lifecycle (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED or CANCELLED) with event timeline and next stage countdown.',
    schema: TrackOrderInputSchema,
  },
  {
    name: 'cancel_order',
    required: true,
    description:
      'Cancel a user-owned order only while in PLACED, ACCEPTED, or PREPARING status.',
    schema: CancelOrderInputSchema,
  },
  {
    name: 'update_cart_item',
    required: false,
    description:
      'Supplementary helper: update quantity of a dish in the cart (0 removes it). Re-checks diet and allergen guardrails.',
    schema: UpdateCartItemInputSchema,
  },
  {
    name: 'remove_from_cart',
    required: false,
    description: 'Supplementary helper: remove a dish from the cart by dish_id.',
    schema: RemoveFromCartInputSchema,
  },
  {
    name: 'get_order_history',
    required: false,
    description:
      'Supplementary helper: fetch recent user orders and favorite dish preferences ("your usual").',
    schema: GetOrderHistoryInputSchema,
  },
] as const;

type ResolveUserFn = (
  extra: Record<string, unknown> | undefined,
) => Promise<SafeUserProfile>;

export function registerTwiggyTools(server: McpServer, resolveUser: ResolveUserFn) {
  const wrap =
    <TArgs>(fn: (ctx: ToolExecutionContext, args: TArgs) => Promise<unknown>) =>
    async (args: TArgs, mcpCtx: { http?: { authInfo?: { extra?: Record<string, unknown> } } }) => {
      try {
        const user = await resolveUser(mcpCtx?.http?.authInfo?.extra);
        const result = await fn({ user, source: 'mcp' }, args);
        return okToolResult(result as Record<string, unknown>);
      } catch (err) {
        return errToolResult(err);
      }
    };

  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description: TOOL_METADATA[0].description,
      inputSchema: SearchRestaurantsInputSchema,
    },
    wrap(runSearchRestaurants),
  );

  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description: TOOL_METADATA[1].description,
      inputSchema: GetMenuInputSchema,
    },
    wrap(runGetMenu),
  );

  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description: TOOL_METADATA[2].description,
      inputSchema: AddToCartInputSchema,
    },
    wrap(runAddToCart),
  );

  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description: TOOL_METADATA[3].description,
      inputSchema: ViewCartInputSchema,
    },
    wrap((ctx) => runViewCart(ctx)),
  );

  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description: TOOL_METADATA[4].description,
      inputSchema: PreviewOrderInputSchema,
    },
    wrap((ctx) => runPreviewOrder(ctx)),
  );

  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description: TOOL_METADATA[5].description,
      inputSchema: PlaceOrderInputSchema,
    },
    wrap(runPlaceOrder),
  );

  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description: TOOL_METADATA[6].description,
      inputSchema: TrackOrderInputSchema,
    },
    wrap(runTrackOrder),
  );

  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: TOOL_METADATA[7].description,
      inputSchema: CancelOrderInputSchema,
    },
    wrap(runCancelOrder),
  );

  server.registerTool(
    'update_cart_item',
    {
      title: 'Update Cart Item',
      description: TOOL_METADATA[8].description,
      inputSchema: UpdateCartItemInputSchema,
    },
    wrap(runUpdateCartItem),
  );

  server.registerTool(
    'remove_from_cart',
    {
      title: 'Remove Cart Item',
      description: TOOL_METADATA[9].description,
      inputSchema: RemoveFromCartInputSchema,
    },
    wrap(runRemoveFromCart),
  );

  server.registerTool(
    'get_order_history',
    {
      title: 'Get Order History',
      description: TOOL_METADATA[10].description,
      inputSchema: GetOrderHistoryInputSchema,
    },
    wrap(runGetOrderHistory),
  );
}
