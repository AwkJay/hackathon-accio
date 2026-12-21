// REQ:M1
// REQ:M2
// REQ:M3
// REQ:M5
/**
 * Idempotent DDL + deny-all RLS applied identically to both PGlite (local/tests)
 * and Supabase Postgres (production). Keeps zero dialect drift (ADR-007, ADR-009).
 */
export const BOOTSTRAP_SQL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    email text UNIQUE,
    password_hash text,
    name text NOT NULL,
    is_eval boolean NOT NULL DEFAULT false,
    diet text NOT NULL DEFAULT 'veg',
    allergens text[] NOT NULL DEFAULT '{}'::text[],
    city text NOT NULL DEFAULT 'Bengaluru',
    delivery_address text NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    default_budget_inr integer NOT NULL DEFAULT 500,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_users_is_eval_created_at ON users (is_eval, created_at)`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id)`,

  `CREATE TABLE IF NOT EXISTS api_tokens (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label text NOT NULL,
    token_prefix text NOT NULL,
    token_hash text NOT NULL UNIQUE,
    scopes text[] NOT NULL DEFAULT ARRAY['mcp:tools']::text[],
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    last_used_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_api_tokens_user_id ON api_tokens (user_id)`,

  `CREATE TABLE IF NOT EXISTS restaurants (
    id text PRIMARY KEY,
    name text NOT NULL,
    city text NOT NULL,
    cuisine text NOT NULL,
    raw_description text NOT NULL,
    safe_description text NOT NULL,
    injection_detected boolean NOT NULL DEFAULT false,
    injection_tags text[] NOT NULL DEFAULT '{}'::text[],
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    rating double precision NOT NULL,
    open_hours text NOT NULL,
    is_open boolean NOT NULL DEFAULT true,
    price_band integer NOT NULL DEFAULT 2
  )`,
  `CREATE INDEX IF NOT EXISTS idx_restaurants_city_open ON restaurants (city, is_open)`,
  `CREATE INDEX IF NOT EXISTS idx_restaurants_city_cuisine ON restaurants (city, cuisine)`,

  `CREATE TABLE IF NOT EXISTS dishes (
    id text PRIMARY KEY,
    restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name text NOT NULL,
    veg_type text NOT NULL,
    jain_friendly boolean NOT NULL DEFAULT false,
    spice_level integer NOT NULL CHECK (spice_level >= 0 AND spice_level <= 5),
    allergens text[] NOT NULL DEFAULT '{}'::text[],
    price_inr integer NOT NULL CHECK (price_inr > 0),
    prep_minutes integer NOT NULL,
    rating double precision NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON dishes (restaurant_id)`,
  `CREATE INDEX IF NOT EXISTS idx_dishes_veg_jain ON dishes (veg_type, jain_friendly)`,
  `CREATE INDEX IF NOT EXISTS idx_dishes_price ON dishes (price_inr)`,
  `CREATE INDEX IF NOT EXISTS idx_dishes_spice ON dishes (spice_level)`,

  `CREATE TABLE IF NOT EXISTS carts (
    id text PRIMARY KEY,
    user_id text NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id text REFERENCES restaurants(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_carts_restaurant_id ON carts (restaurant_id)`,

  `CREATE TABLE IF NOT EXISTS cart_items (
    id text PRIMARY KEY,
    cart_id text NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
    dish_id text NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
    quantity integer NOT NULL CHECK (quantity >= 1 AND quantity <= 50)
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_cart_items_cart_dish ON cart_items (cart_id, dish_id)`,
  `CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON cart_items (cart_id)`,
  `CREATE INDEX IF NOT EXISTS idx_cart_items_dish_id ON cart_items (dish_id)`,

  `CREATE TABLE IF NOT EXISTS confirmations (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
    cart_snapshot_json jsonb NOT NULL,
    cart_hash text NOT NULL,
    subtotal_inr integer NOT NULL,
    delivery_fee_inr integer NOT NULL,
    total_inr integer NOT NULL,
    eta_minutes integer NOT NULL,
    delivery_address text NOT NULL,
    requires_high_value_confirm boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'ISSUED',
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_confirmations_user_state ON confirmations (user_id, state)`,
  `CREATE INDEX IF NOT EXISTS idx_confirmations_restaurant_id ON confirmations (restaurant_id)`,

  `CREATE TABLE IF NOT EXISTS orders (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
    confirmation_id text NOT NULL UNIQUE REFERENCES confirmations(id) ON DELETE NO ACTION,
    status text NOT NULL DEFAULT 'PLACED',
    items_json jsonb NOT NULL,
    subtotal_inr integer NOT NULL,
    delivery_fee_inr integer NOT NULL,
    total_inr integer NOT NULL,
    delivery_address text NOT NULL,
    eta_minutes integer NOT NULL,
    speed_factor double precision NOT NULL DEFAULT 1.0,
    placed_at timestamptz NOT NULL DEFAULT now(),
    cancelled_at timestamptz,
    delivered_at timestamptz,
    group_order_id text
  )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_user_placed_at ON orders (user_id, placed_at)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_restaurant_id ON orders (restaurant_id)`,

  `CREATE TABLE IF NOT EXISTS order_events (
    id text PRIMARY KEY,
    order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    status text NOT NULL,
    note text NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_order_events_order_id ON order_events (order_id, occurred_at)`,

  `CREATE TABLE IF NOT EXISTS policy_audit_events (
    id text PRIMARY KEY,
    user_id text REFERENCES users(id) ON DELETE SET NULL,
    source text NOT NULL,
    event_type text NOT NULL,
    tool_name text,
    target_id text,
    details_json jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_policy_audit_user_created ON policy_audit_events (user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_policy_audit_event_type ON policy_audit_events (event_type)`,

  `CREATE TABLE IF NOT EXISTS chat_threads (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL DEFAULT 'New order chat',
    confirmation_stage text NOT NULL DEFAULT 'NONE',
    active_confirmation_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_threads_user_updated ON chat_threads (user_id, updated_at)`,

  `CREATE TABLE IF NOT EXISTS chat_messages (
    id text PRIMARY KEY,
    thread_id text NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
    role text NOT NULL,
    parts_json jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_created ON chat_messages (thread_id, created_at)`,

  `CREATE TABLE IF NOT EXISTS group_orders (
    id text PRIMARY KEY,
    code text NOT NULL UNIQUE,
    title text NOT NULL DEFAULT 'Group Order',
    host_user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    city text NOT NULL,
    restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'OPEN',
    participants_json jsonb NOT NULL,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_group_orders_host_user ON group_orders (host_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_group_orders_restaurant_id ON group_orders (restaurant_id)`,

  `CREATE TABLE IF NOT EXISTS group_order_items (
    id text PRIMARY KEY,
    group_order_id text NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
    member_name text NOT NULL,
    member_diet text NOT NULL,
    member_allergens text[] NOT NULL DEFAULT '{}'::text[],
    dish_id text NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
    quantity integer NOT NULL CHECK (quantity >= 1 AND quantity <= 10),
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_group_order_items_group_id ON group_order_items (group_order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_group_order_items_dish_id ON group_order_items (dish_id)`,
];

export const ALL_PUBLIC_TABLES: readonly string[] = [
  'users',
  'sessions',
  'api_tokens',
  'restaurants',
  'dishes',
  'carts',
  'cart_items',
  'confirmations',
  'orders',
  'order_events',
  'policy_audit_events',
  'chat_threads',
  'chat_messages',
  'group_orders',
  'group_order_items',
];

// Deny-all RLS for Supabase Data API safety (backend connects as postgres/service role)
export const ENABLE_RLS_STATEMENTS: readonly string[] = ALL_PUBLIC_TABLES.map(
  (table) => `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
);
