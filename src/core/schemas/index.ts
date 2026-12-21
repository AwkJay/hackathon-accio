import { z } from 'zod';
import {
  CITIES,
  DIETS,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
} from '@/core/policy/normalize';

// REQ:M1
// REQ:M2
// REQ:M3
// REQ:M5
export const CitySchema = z.enum(CITIES);
export const DietSchema = z.enum(DIETS);

export const NormalizedCitySchema = z
  .string()
  .min(1)
  .transform((val, ctx) => {
    const normalized = normalizeCity(val);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: `Unsupported city "${val}". Expected one of: ${CITIES.join(', ')}.`,
      });
      return z.NEVER;
    }
    return normalized;
  });

export const NormalizedDietSchema = z
  .string()
  .min(1)
  .transform((val, ctx) => {
    const normalized = normalizeDiet(val);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: `Unsupported diet "${val}". Expected one of: ${DIETS.join(', ')}.`,
      });
      return z.NEVER;
    }
    return normalized;
  });

export const NormalizedAllergensSchema = z
  .array(z.string())
  .default([])
  .transform((items) => normalizeAllergens(items));

export const EvalBudgetSchema = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === undefined || val === null || val === '') return 500;
    const num = typeof val === 'string' ? Number(val.trim()) : val;
    if (!Number.isFinite(num) || num <= 0) return 500;
    return Math.min(100000, Math.round(num));
  });

// Required contract: POST /api/eval/token
export const EvalTokenRequestSchema = z.object({
  diet: NormalizedDietSchema,
  allergens: NormalizedAllergensSchema.optional().default([]),
  city: NormalizedCitySchema.optional().default('Bengaluru'),
  budget: EvalBudgetSchema.optional().default(500),
});

export const SignupSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(80),
  diet: NormalizedDietSchema.default('veg'),
  allergens: NormalizedAllergensSchema.optional().default([]),
  city: NormalizedCitySchema.default('Bengaluru'),
  delivery_address: z.string().trim().min(5).max(300),
  default_budget_inr: z.coerce.number().int().positive().max(100000).default(500),
});

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

export const ProfileUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    diet: NormalizedDietSchema.optional(),
    allergens: NormalizedAllergensSchema.optional(),
    city: NormalizedCitySchema.optional(),
    delivery_address: z.string().trim().min(5).max(300).optional(),
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
    default_budget_inr: z.coerce.number().int().positive().max(100000).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one profile field must be provided.',
  });

export const CreateApiTokenSchema = z.object({
  label: z.string().trim().min(1).max(80),
  expires_in_days: z.coerce.number().int().min(1).max(90).default(30),
});

// === Shared MCP + REST tool input schemas ===

export const SearchRestaurantsInputSchema = z.object({
  query: z.string().trim().max(120).optional(),
  city: z.string().trim().max(60).optional(),
  cuisine: z.string().trim().max(60).optional(),
  veg_only: z.boolean().optional(),
  jain_only: z.boolean().optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  max_price: z.number().int().positive().max(10000).optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_minutes: z.number().int().positive().max(240).optional(),
  include_closed: z.boolean().optional().default(false),
  safe_only: z.boolean().optional().default(true),
  sort: z.enum(['rating', 'eta', 'price', 'distance']).optional().default('rating'),
  limit: z.number().int().min(1).max(25).optional().default(10),
  offset: z.number().int().min(0).max(500).optional().default(0),
});

export const GetMenuInputSchema = z.object({
  restaurant_id: z.string().trim().min(1).max(32),
  query: z.string().trim().max(120).optional(),
  safe_only: z.boolean().optional().default(false),
  max_price: z.number().int().positive().max(10000).optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  limit: z.number().int().min(1).max(50).optional().default(25),
});

export const AddToCartInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(32),
  quantity: z.number().int().min(1).max(20).optional().default(1),
  replace_cart_if_different_restaurant: z.boolean().optional().default(false),
});

export const ViewCartInputSchema = z.object({});

export const PreviewOrderInputSchema = z.object({});

export const PlaceOrderInputSchema = z.object({
  confirmation_id: z.string().trim().min(1).max(128),
  high_value_confirmed: z.boolean().optional().default(false),
  acknowledged_total_inr: z.number().int().positive().max(1000000).optional(),
});

export const TrackOrderInputSchema = z.object({
  order_id: z.string().trim().min(1).max(64),
});

export const CancelOrderInputSchema = z.object({
  order_id: z.string().trim().min(1).max(64),
  reason: z.string().trim().max(240).optional(),
});

export const UpdateCartItemInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(32),
  quantity: z.number().int().min(0).max(50),
});

export const RemoveFromCartInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(32),
});

export const GetOrderHistoryInputSchema = z.object({
  limit: z.number().int().min(1).max(20).optional().default(5),
});

export const GetSuggestionsInputSchema = z.object({
  mood: z.string().trim().max(60).optional(),
  meal_time: z
    .enum(['breakfast', 'lunch', 'snack', 'dinner', 'late_night'])
    .optional(),
});

// Group order bonus schemas
export const CreateGroupOrderSchema = z.object({
  restaurant_id: z.string().trim().min(1).max(32),
  title: z.string().trim().min(1).max(80).optional(),
});

export const AddGroupItemSchema = z.object({
  member_name: z.string().trim().min(1).max(50),
  member_diet: NormalizedDietSchema.default('veg'),
  member_allergens: NormalizedAllergensSchema.optional().default([]),
  dish_id: z.string().trim().min(1).max(32),
  quantity: z.number().int().min(1).max(10).default(1),
});

// === Shared MCP tool output schemas (Zod v4 looseObject preserves safe forward-compatible fields) ===

export const SearchRestaurantsOutputSchema = z.looseObject({
  city: z.string(),
  total_matches: z.number().int().nonnegative(),
  data_trust: z.literal('untrusted_merchant_data'),
  restaurants: z.array(z.looseObject({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    is_open: z.boolean(),
    rating: z.number(),
    min_eta_minutes: z.number(),
    min_price_inr: z.number(),
  })),
});

export const GetMenuOutputSchema = z.looseObject({
  restaurant: z.looseObject({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    is_open: z.boolean(),
  }),
  total_dishes: z.number().int().nonnegative(),
  dishes: z.array(z.looseObject({
    id: z.string(),
    name: z.string(),
    price_inr: z.number(),
    eligible: z.boolean(),
    allergens: z.array(z.string()),
  })),
});

export const ViewCartOutputSchema = z.looseObject({
  cart_id: z.string(),
  items: z.array(z.looseObject({
    dish_id: z.string(),
    name: z.string(),
    quantity: z.number().int(),
    line_total_inr: z.number(),
  })),
  subtotal_inr: z.number(),
  delivery_fee_inr: z.number(),
  total_inr: z.number(),
  requires_high_value_confirm: z.boolean(),
  delivery_address: z.string(),
});

export const AddToCartOutputSchema = z.looseObject({
  cart: ViewCartOutputSchema,
});

export const PreviewOrderOutputSchema = z.looseObject({
  confirmation_id: z.string(),
  expires_at: z.string(),
  ttl_seconds: z.number().int(),
  cart_hash: z.string(),
  subtotal_inr: z.number(),
  delivery_fee_inr: z.number(),
  total_inr: z.number(),
  eta_minutes: z.number(),
  delivery_address: z.string(),
  requires_high_value_confirm: z.boolean(),
});

export const PlaceOrderOutputSchema = z.looseObject({
  order_id: z.string(),
  status: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  total_inr: z.number(),
  eta_minutes: z.number(),
  delivery_address: z.string(),
  can_cancel: z.boolean(),
});

export const TrackOrderOutputSchema = z.looseObject({
  order_id: z.string(),
  status: z.string(),
  progress_pct: z.number(),
  can_cancel: z.boolean(),
  total_inr: z.number(),
  events: z.array(z.looseObject({
    status: z.string(),
    note: z.string(),
    occurred_at: z.string(),
  })),
});

export const CancelOrderOutputSchema = z.looseObject({
  order_id: z.string(),
  status: z.string(),
  cancelled_at: z.string(),
});

export const GetOrderHistoryOutputSchema = z.looseObject({
  orders: z.array(z.looseObject({ order_id: z.string(), status: z.string() })),
  preferences: z.looseObject({ total_orders: z.number().int() }),
});

export const GetSuggestionsOutputSchema = z.looseObject({
  city: z.string(),
  source: z.string(),
  summary: z.string(),
  mealSlot: z.string(),
  suggestions: z.array(z.looseObject({
    id: z.string(),
    name: z.string(),
    cuisine: z.string(),
    rating: z.number(),
  })),
});

export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;
export type SearchRestaurantsInput = z.infer<typeof SearchRestaurantsInputSchema>;
export type GetMenuInput = z.infer<typeof GetMenuInputSchema>;
export type AddToCartInput = z.infer<typeof AddToCartInputSchema>;
export type PlaceOrderInput = z.infer<typeof PlaceOrderInputSchema>;
