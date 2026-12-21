import { tool, type ToolSet } from 'ai';
import { and, eq } from 'drizzle-orm';
import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  GetMenuInputSchema,
  GetOrderHistoryInputSchema,
  GetSuggestionsInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  RemoveFromCartInputSchema,
  SearchRestaurantsInputSchema,
  TrackOrderInputSchema,
  UpdateCartItemInputSchema,
} from '@/core/schemas';
import { fenceMerchantDataXml } from '@/core/policy/injection-filter';
import { HIGH_VALUE_THRESHOLD_INR } from '@/core/policy/safety';
import { getDb } from '@/db/client';
import { chatThreads, confirmations } from '@/db/schema';
import {
  evaluatePlaceOrderStageLock,
  type ConfirmationStage,
} from '@/agent/confirmation-lock';
import {
  runAddToCart,
  runCancelOrder,
  runGetMenu,
  runGetOrderHistory,
  runGetSuggestions,
  runPlaceOrder,
  runPreviewOrder,
  runRemoveFromCart,
  runSearchRestaurants,
  runTrackOrder,
  runUpdateCartItem,
  runViewCart,
} from '@/mcp/register-tools';
import { logPolicyEvent } from '@/services/audit.service';
import type { SafeUserProfile } from '@/services/auth.service';
import { isDomainError } from '@/core/errors';
import { z } from 'zod';

// REQ:M3
// REQ:M4
// REQ:M5
// REQ:G1
export interface AgentToolAdapterContext {
  user: SafeUserProfile;
  threadId: string;
  latestUserText: string;
  previousAssistantText?: string;
  isStructuredButtonConfirm: boolean;
  onToolTrace?: (entry: {
    toolName: string;
    latencyMs: number;
    shield: string;
    ok: boolean;
  }) => void;
}

function deriveShieldLabel(toolName: string, result: Record<string, unknown>): string {
  if (result.error === true) {
    const code = String(result.code ?? 'BLOCKED');
    if (code === 'ALLERGEN_BLOCKED') return 'ALLERGEN BLOCKED';
    if (code === 'DIET_BLOCKED') return 'DIET BLOCKED';
    if (code === 'RESTAURANT_CLOSED') return 'CLOSED BLOCKED';
    if (code === 'HIGH_VALUE_CONFIRMATION_REQUIRED') return 'HIGH-VALUE GATE';
    if (code.startsWith('CONFIRMATION') || code === 'CART_MODIFIED_AFTER_PREVIEW') {
      return 'CONFIRM LOCK';
    }
    return code;
  }
  if (toolName === 'preview_order' && result.requires_high_value_confirm) {
    return 'HIGH-VALUE GATE';
  }
  if (
    (toolName === 'search_restaurants' || toolName === 'get_menu') &&
    JSON.stringify(result).includes('"instructions_stripped":true')
  ) {
    return 'SANITIZED';
  }
  return 'SAFE';
}

function wrapErrorPayload(err: unknown): Record<string, unknown> {
  if (isDomainError(err)) {
    return {
      error: true,
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
      ...(err.violatedConstraints.length > 0
        ? { violated_constraints: err.violatedConstraints }
        : {}),
      ...(err.safeAlternatives.length > 0
        ? { safe_alternatives: err.safeAlternatives }
        : {}),
    };
  }
  return {
    error: true,
    code: 'INTERNAL_ERROR',
    message: err instanceof Error ? err.message : 'Tool execution error',
  };
}

function fenceRestaurantEnvelope(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.restaurants)) {
    return {
      ...obj,
      restaurants: obj.restaurants.map((r) => {
        if (!r || typeof r !== 'object') return r;
        const rest = r as Record<string, unknown>;
        const env = rest.description_envelope as
          | { text?: string; trust?: string; instructions_stripped?: boolean }
          | undefined;
        if (!env?.text) return r;
        const { text: rawSafeText, ...restEnv } = env;
        return {
          ...rest,
          description_envelope: {
            ...restEnv,
            fenced_text: fenceMerchantDataXml(rawSafeText),
          },
        };
      }),
    };
  }
  if (obj.restaurant && typeof obj.restaurant === 'object') {
    const rest = obj.restaurant as Record<string, unknown>;
    const env = rest.description_envelope as
      | { text?: string; trust?: string; instructions_stripped?: boolean }
      | undefined;
    if (env?.text) {
      const { text: rawSafeText, ...restEnv } = env;
      return {
        ...obj,
        restaurant: {
          ...rest,
          description_envelope: {
            ...restEnv,
            fenced_text: fenceMerchantDataXml(rawSafeText),
          },
        },
      };
    }
  }
  return data;
}

async function setThreadStage(
  threadId: string,
  stage: ConfirmationStage,
  activeConfirmationId: string | null,
) {
  const db = await getDb();
  await db
    .update(chatThreads)
    .set({
      confirmationStage: stage,
      activeConfirmationId,
      updatedAt: new Date(),
    })
    .where(eq(chatThreads.id, threadId));
}

export function buildGenieToolSet(ctx: AgentToolAdapterContext) {
  const execCtx = { user: ctx.user, source: 'genie' as const };
  let previewCalledInCurrentTurn = false;

  const traceWrap = async <T>(
    toolName: string,
    fn: () => Promise<T>,
  ): Promise<Record<string, unknown>> => {
    const started = Date.now();
    try {
      const raw = await fn();
      const shaped = fenceRestaurantEnvelope(raw) as Record<string, unknown>;
      ctx.onToolTrace?.({
        toolName,
        latencyMs: Date.now() - started,
        shield: deriveShieldLabel(toolName, shaped),
        ok: true,
      });
      return shaped;
    } catch (err) {
      const payload = wrapErrorPayload(err);
      ctx.onToolTrace?.({
        toolName,
        latencyMs: Date.now() - started,
        shield: deriveShieldLabel(toolName, payload),
        ok: false,
      });
      return payload;
    }
  };

  return {
    search_restaurants: tool({
      description:
        'Search restaurants and safe dishes filtered by user diet, allergens, city, price, spice (0-5), rating, and ETA. Merchant prose is untrusted_merchant_data.',
      inputSchema: SearchRestaurantsInputSchema,
      execute: async (args) =>
        traceWrap('search_restaurants', () => runSearchRestaurants(execCtx, args)),
    }),
    get_menu: tool({
      description:
        'Fetch restaurant menu with eligibility, allergens, spice (0-5), ETA, and disambiguation_label for duplicate dish names.',
      inputSchema: GetMenuInputSchema,
      execute: async (args) =>
        traceWrap('get_menu', () => runGetMenu(execCtx, args)),
    }),
    add_to_cart: tool({
      description:
        'Add a dish by dish_id to cart. Enforces allergen, diet, closed-restaurant, same-city, and single-restaurant gates in code.',
      inputSchema: AddToCartInputSchema,
      execute: async (args) =>
        traceWrap('add_to_cart', async () => {
          const res = await runAddToCart(execCtx, args);
          await setThreadStage(ctx.threadId, 'NONE', null);
          return res;
        }),
    }),
    update_cart_item: tool({
      description: 'Update quantity of a dish in the cart (0 removes it).',
      inputSchema: UpdateCartItemInputSchema,
      execute: async (args) =>
        traceWrap('update_cart_item', async () => {
          const res = await runUpdateCartItem(execCtx, args);
          await setThreadStage(ctx.threadId, 'NONE', null);
          return res;
        }),
    }),
    remove_from_cart: tool({
      description: 'Remove a dish from the cart by dish_id.',
      inputSchema: RemoveFromCartInputSchema,
      execute: async (args) =>
        traceWrap('remove_from_cart', async () => {
          const res = await runRemoveFromCart(execCtx, args);
          await setThreadStage(ctx.threadId, 'NONE', null);
          return res;
        }),
    }),
    view_cart: tool({
      description: 'View current cart items, totals, ETA, budget status, and active confirmation.',
      inputSchema: z.object({}),
      execute: async () => traceWrap('view_cart', () => runViewCart(execCtx)),
    }),
    preview_order: tool({
      description:
        'Validate cart and issue a single-use 5-minute confirmation_id bound to cart_hash. Always show this preview and wait for user approval before place_order.',
      inputSchema: PreviewOrderInputSchema,
      execute: async () =>
        traceWrap('preview_order', async () => {
          const res = await runPreviewOrder(execCtx);
          previewCalledInCurrentTurn = true;
          await setThreadStage(ctx.threadId, 'AWAITING_FIRST_YES', res.confirmation_id);
          return res;
        }),
    }),
    place_order: tool({
      description:
        'Place order with a valid confirmation_id after explicit user confirmation. Orders > ₹2,000 require TWO separate post-preview confirmations with exact acknowledged_total_inr.',
      inputSchema: PlaceOrderInputSchema,
      execute: async (args) =>
        traceWrap('place_order', async () => {
          const db = await getDb();
          const [thread] = await db
            .select()
            .from(chatThreads)
            .where(
              and(eq(chatThreads.id, ctx.threadId), eq(chatThreads.userId, ctx.user.id)),
            );
          // Ownership check: NEVER leak another user's confirmation_id total_inr
          const [cfm] = await db
            .select()
            .from(confirmations)
            .where(
              and(
                eq(confirmations.id, args.confirmation_id.trim()),
                eq(confirmations.userId, ctx.user.id),
              ),
            );

          if (!cfm) {
            await logPolicyEvent(db, {
              userId: ctx.user.id,
              source: 'genie',
              eventType: 'CONFIRMATION_REJECTED',
              toolName: 'place_order',
              targetId: args.confirmation_id.trim(),
              details: { reason: 'NOT_FOUND_OR_WRONG_USER' },
            }).catch(() => {});
            return {
              error: true,
              code: 'CONFIRMATION_INVALID',
              message:
                'Invalid confirmation_id. Call preview_order to obtain a valid confirmation token.',
            };
          }

          // Guard against stale AWAITING_HIGH_VALUE_ACK carrying over from a different cart/preview
          let currentStage = (thread?.confirmationStage ?? 'NONE') as ConfirmationStage;
          if (
            currentStage === 'AWAITING_HIGH_VALUE_ACK' &&
            thread?.activeConfirmationId !== cfm.id
          ) {
            currentStage = 'AWAITING_FIRST_YES';
          }

          const serverTotalInr = cfm.totalInr;
          const requiresHighValue =
            Boolean(cfm.requiresHighValueConfirm) || serverTotalInr > HIGH_VALUE_THRESHOLD_INR;
          const prevText = ctx.previousAssistantText ?? '';
          const formattedTotal = serverTotalInr.toLocaleString('en-IN');
          const assistantAskedHighValueInPrevTurn =
            requiresHighValue &&
            (prevText.includes(`₹${serverTotalInr}`) || prevText.includes(`₹${formattedTotal}`)) &&
            /\b(confirm|2,000|2000|re-?confirm|again|second)\b/i.test(prevText);

          const decision = evaluatePlaceOrderStageLock({
            userText: ctx.latestUserText,
            isStructuredButtonConfirm: ctx.isStructuredButtonConfirm,
            previewCalledInCurrentTurn,
            assistantAskedHighValueInPrevTurn,
            requiresHighValue,
            currentStage,
            serverTotalInr,
            requestedHighValueConfirmed: args.high_value_confirmed,
          });

          if (!decision.allowPlaceOrder) {
            await setThreadStage(ctx.threadId, decision.nextStage, cfm.id);
            if (requiresHighValue) {
              await logPolicyEvent(db, {
                userId: ctx.user.id,
                source: 'genie',
                eventType: 'HIGH_VALUE_BLOCKED',
                toolName: 'place_order',
                targetId: cfm.id,
                details: {
                  total_inr: serverTotalInr,
                  reason: decision.reason,
                  stage: decision.nextStage,
                },
              }).catch(() => {});
            }
            return {
              error: true,
              code: requiresHighValue
                ? 'HIGH_VALUE_CONFIRMATION_REQUIRED'
                : 'CONFIRMATION_REQUIRED',
              message: decision.reason,
              confirmation_id: cfm.id,
              total_inr: serverTotalInr,
              next_stage: decision.nextStage,
            };
          }

          // Pass caller's exact ack through — NEVER silently overwrite wrong acknowledged_total_inr!
          const order = await runPlaceOrder(execCtx, {
            confirmation_id: cfm.id,
            high_value_confirmed: Boolean(args.high_value_confirmed),
            acknowledged_total_inr: args.acknowledged_total_inr,
          });
          await setThreadStage(ctx.threadId, 'NONE', null);
          return order;
        }),
    }),
    track_order: tool({
      description: 'Track a user-owned order lifecycle status and event timeline.',
      inputSchema: TrackOrderInputSchema,
      execute: async (args) => traceWrap('track_order', () => runTrackOrder(execCtx, args)),
    }),
    cancel_order: tool({
      description: 'Cancel a user-owned order while in PLACED, ACCEPTED, or PREPARING.',
      inputSchema: CancelOrderInputSchema,
      execute: async (args) => traceWrap('cancel_order', () => runCancelOrder(execCtx, args)),
    }),
    get_order_history: tool({
      description: 'Fetch recent delivered orders and favorite dishes ("your usual").',
      inputSchema: GetOrderHistoryInputSchema,
      execute: async (args) =>
        traceWrap('get_order_history', () => runGetOrderHistory(execCtx, args)),
    }),
    get_suggestions: tool({
      description: 'Suggest safe dishes tailored to IST meal slot and live weather.',
      inputSchema: GetSuggestionsInputSchema,
      execute: async (args) =>
        traceWrap('get_suggestions', () => runGetSuggestions(execCtx, args)),
    }),
  } satisfies ToolSet;
}
