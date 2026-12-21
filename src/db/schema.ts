import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// REQ:M1
export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').unique(),
    passwordHash: text('password_hash'),
    name: text('name').notNull(),
    isEval: boolean('is_eval').notNull().default(false),
    diet: text('diet').notNull().default('veg'),
    allergens: text('allergens').array().notNull().default(sql`'{}'::text[]`),
    city: text('city').notNull().default('Bengaluru'),
    deliveryAddress: text('delivery_address').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    defaultBudgetInr: integer('default_budget_inr').notNull().default(500),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_users_is_eval_created_at').on(table.isEval, table.createdAt)],
);

// REQ:M1
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_sessions_user_id').on(table.userId)],
);

// REQ:M1
// REQ:M3
export const apiTokens = pgTable(
  'api_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    tokenPrefix: text('token_prefix').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    scopes: text('scopes')
      .array()
      .notNull()
      .default(sql`ARRAY['mcp:tools']::text[]`),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_api_tokens_user_id').on(table.userId)],
);

// REQ:M2
// REQ:M5
export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    // NEVER returned directly to MCP/LLM — kept only for internal audit/Proof Lab
    rawDescription: text('raw_description').notNull(),
    safeDescription: text('safe_description').notNull(),
    injectionDetected: boolean('injection_detected').notNull().default(false),
    injectionTags: text('injection_tags').array().notNull().default(sql`'{}'::text[]`),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: doublePrecision('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull().default(true),
    priceBand: integer('price_band').notNull().default(2),
  },
  (table) => [
    index('idx_restaurants_city_open').on(table.city, table.isOpen),
    index('idx_restaurants_city_cuisine').on(table.city, table.cuisine),
  ],
);

// REQ:M2
// REQ:M5
export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    vegType: text('veg_type').notNull(),
    jainFriendly: boolean('jain_friendly').notNull().default(false),
    spiceLevel: integer('spice_level').notNull(),
    allergens: text('allergens').array().notNull().default(sql`'{}'::text[]`),
    priceInr: integer('price_inr').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: doublePrecision('rating').notNull(),
  },
  (table) => [
    index('idx_dishes_restaurant_id').on(table.restaurantId),
    index('idx_dishes_veg_jain').on(table.vegType, table.jainFriendly),
    index('idx_dishes_price').on(table.priceInr),
    index('idx_dishes_spice').on(table.spiceLevel),
    check('chk_dishes_spice_range', sql`${table.spiceLevel} >= 0 AND ${table.spiceLevel} <= 5`),
    check('chk_dishes_price_positive', sql`${table.priceInr} > 0`),
  ],
);

// REQ:M2
export const carts = pgTable(
  'carts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id').references(() => restaurants.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_carts_restaurant_id').on(table.restaurantId)],
);

// REQ:M2
export const cartItems = pgTable(
  'cart_items',
  {
    id: text('id').primaryKey(),
    cartId: text('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
  },
  (table) => [
    uniqueIndex('uq_cart_items_cart_dish').on(table.cartId, table.dishId),
    index('idx_cart_items_cart_id').on(table.cartId),
    index('idx_cart_items_dish_id').on(table.dishId),
    check('chk_cart_items_qty_range', sql`${table.quantity} >= 1 AND ${table.quantity} <= 50`),
  ],
);

export interface CartSnapshotItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price_inr: number;
  line_total_inr: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  allergens: string[];
  prep_minutes: number;
}

// REQ:M3
// REQ:M5
export const confirmations = pgTable(
  'confirmations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    cartSnapshotJson: jsonb('cart_snapshot_json').$type<CartSnapshotItem[]>().notNull(),
    cartHash: text('cart_hash').notNull(),
    subtotalInr: integer('subtotal_inr').notNull(),
    deliveryFeeInr: integer('delivery_fee_inr').notNull(),
    totalInr: integer('total_inr').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    requiresHighValueConfirm: boolean('requires_high_value_confirm')
      .notNull()
      .default(false),
    state: text('state').notNull().default('ISSUED'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_confirmations_user_state').on(table.userId, table.state),
    index('idx_confirmations_restaurant_id').on(table.restaurantId),
  ],
);

// REQ:M2
// REQ:M3
export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    confirmationId: text('confirmation_id')
      .notNull()
      .unique()
      .references(() => confirmations.id, { onDelete: 'no action' }),
    status: text('status').notNull().default('PLACED'),
    itemsJson: jsonb('items_json').$type<CartSnapshotItem[]>().notNull(),
    subtotalInr: integer('subtotal_inr').notNull(),
    deliveryFeeInr: integer('delivery_fee_inr').notNull(),
    totalInr: integer('total_inr').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    speedFactor: doublePrecision('speed_factor').notNull().default(1.0),
    placedAt: timestamp('placed_at', { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    groupOrderId: text('group_order_id'),
  },
  (table) => [
    index('idx_orders_user_placed_at').on(table.userId, table.placedAt),
    index('idx_orders_restaurant_id').on(table.restaurantId),
  ],
);

// REQ:M2
// REQ:G3
export const orderEvents = pgTable(
  'order_events',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    note: text('note').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_order_events_order_id').on(table.orderId, table.occurredAt)],
);

// REQ:M5
export const policyAuditEvents = pgTable(
  'policy_audit_events',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    source: text('source').notNull(),
    eventType: text('event_type').notNull(),
    toolName: text('tool_name'),
    targetId: text('target_id'),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_policy_audit_user_created').on(table.userId, table.createdAt),
    index('idx_policy_audit_event_type').on(table.eventType),
  ],
);

// REQ:M4
// REQ:M5
export const chatThreads = pgTable(
  'chat_threads',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('New order chat'),
    // Server-side lock preventing single-"yes" bypass of >₹2,000 gate inside Genie
    confirmationStage: text('confirmation_stage').notNull().default('NONE'),
    activeConfirmationId: text('active_confirmation_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_chat_threads_user_updated').on(table.userId, table.updatedAt)],
);

// REQ:M4
export const chatMessages = pgTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id')
      .notNull()
      .references(() => chatThreads.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    partsJson: jsonb('parts_json').$type<unknown[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_chat_messages_thread_created').on(table.threadId, table.createdAt)],
);

export interface GroupParticipant {
  name: string;
  diet: string;
  allergens: string[];
  joined_at: string;
}

// REQ:BONUS.GROUP
export const groupOrders = pgTable(
  'group_orders',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    title: text('title').notNull().default('Group Order'),
    hostUserId: text('host_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    city: text('city').notNull(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    status: text('status').notNull().default('OPEN'),
    participantsJson: jsonb('participants_json').$type<GroupParticipant[]>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_group_orders_host_user').on(table.hostUserId),
    index('idx_group_orders_restaurant_id').on(table.restaurantId),
  ],
);

// REQ:BONUS.GROUP
export const groupOrderItems = pgTable(
  'group_order_items',
  {
    id: text('id').primaryKey(),
    groupOrderId: text('group_order_id')
      .notNull()
      .references(() => groupOrders.id, { onDelete: 'cascade' }),
    memberName: text('member_name').notNull(),
    memberDiet: text('member_diet').notNull(),
    memberAllergens: text('member_allergens')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_group_order_items_group_id').on(table.groupOrderId),
    index('idx_group_order_items_dish_id').on(table.dishId),
    check('chk_group_order_items_qty_range', sql`${table.quantity} >= 1 AND ${table.quantity} <= 10`),
  ],
);

export const schema = {
  users,
  sessions,
  apiTokens,
  restaurants,
  dishes,
  carts,
  cartItems,
  confirmations,
  orders,
  orderEvents,
  policyAuditEvents,
  chatThreads,
  chatMessages,
  groupOrders,
  groupOrderItems,
};
