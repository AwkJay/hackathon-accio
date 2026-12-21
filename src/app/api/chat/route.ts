import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { evaluatePlaceOrderStageLock, type ConfirmationStage } from '@/agent/confirmation-lock';
import { evaluateTurnDecisions } from '@/agent/decision-gate';
import {
  FALLBACK_GENIE_MODEL,
  getGenieLanguageModel,
  isRetryableModelError,
  isTokenLabConfigured,
  PRIMARY_GENIE_MODEL,
} from '@/agent/model';
import { buildGenieInstructions } from '@/agent/prompt';
import { buildGenieToolSet } from '@/agent/tool-adapter';
import { DomainError } from '@/core/errors';
import { getDb } from '@/db/client';
import { confirmations, chatMessages, chatThreads } from '@/db/schema';
import { runPlaceOrder } from '@/mcp/register-tools';
import { requireAuth } from '@/lib/auth-guard';
import { generateId } from '@/lib/crypto';
import { handleRouteError, readJsonBody } from '@/lib/http';
import { checkRateLimit } from '@/lib/rate-limit';
import { logPolicyEvent } from '@/services/audit.service';
import { getCartDto } from '@/services/cart.service';
import { getCityContext } from '@/services/context.service';
import { getUserPreferences } from '@/services/preferences.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// REQ:M4
// REQ:G1
// REQ:G2
const ALLOWED_TOOL_TYPES = [
  'tool-search_restaurants',
  'tool-get_menu',
  'tool-add_to_cart',
  'tool-update_cart_item',
  'tool-remove_from_cart',
  'tool-view_cart',
  'tool-preview_order',
  'tool-place_order',
  'tool-track_order',
  'tool-cancel_order',
  'tool-get_order_history',
  'tool-get_suggestions',
] as const;

const TextPartSchema = z.object({
  type: z.literal('text'),
  text: z.string().max(12_000),
  state: z.enum(['streaming', 'done']).optional(),
  providerMetadata: z.record(z.string(), z.unknown()).optional(),
});

const ReasoningPartSchema = z.object({
  type: z.literal('reasoning'),
  id: z.string().max(160).optional(),
  text: z.string().max(24_000),
  state: z.enum(['streaming', 'done']).optional(),
  providerMetadata: z.record(z.string(), z.unknown()).optional(),
});

const StepStartPartSchema = z.object({
  type: z.literal('step-start'),
});

const ToolPartSchema = z.object({
  type: z.enum(ALLOWED_TOOL_TYPES),
  toolCallId: z.string().max(160).optional(),
  title: z.string().max(200).optional(),
  state: z
    .enum([
      'input-streaming',
      'input-available',
      'output-available',
      'output-error',
      'approval-requested',
      'approval-responded',
      'output-denied',
    ])
    .optional(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  errorText: z.string().max(2_000).optional(),
  preliminary: z.boolean().optional(),
  providerExecuted: z.boolean().optional(),
  callProviderMetadata: z.record(z.string(), z.unknown()).optional(),
});

const MessagePartSchema = z.discriminatedUnion('type', [
  TextPartSchema,
  ReasoningPartSchema,
  StepStartPartSchema,
  ToolPartSchema,
]);

// Strictly forbid client-supplied `role: 'system'` and arbitrary passthrough payloads!
const ChatMessageSchema = z.object({
  id: z.string().max(120).optional(),
  role: z.enum(['user', 'assistant']),
  parts: z.array(MessagePartSchema).max(64).optional(),
  content: z.string().max(12_000).optional(),
});

const ChatRequestSchema = z.object({
  messages: z.array(ChatMessageSchema).max(60).optional(),
  threadId: z.string().trim().min(1).max(64).optional(),
  action: z.literal('confirm_order').optional(),
  confirmation_id: z.string().trim().min(1).max(64).optional(),
  acknowledged_total_inr: z.number().int().positive().max(1_000_000).optional(),
});

function extractLatestUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg?.role !== 'user') continue;
    const textPart = msg.parts
      ?.filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map((p) => p.text)
      .join(' ')
      .trim();
    if (textPart) return textPart;
  }
  return '';
}

function readWithAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new Error('Stream aborted'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason ?? new Error('Stream aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(req);
    const limit = checkRateLimit(`chat:${auth.user.id}`, { limit: 30, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        httpStatus: 429,
        message: 'Too many chat turns. Please wait a moment.',
        details: { retry_after_ms: limit.resetMs },
      });
    }

    const parsedBody = ChatRequestSchema.parse(await readJsonBody(req));
    const messages = (parsedBody.messages ?? []).map((m) => ({
      id: m.id ?? generateId('u', 4),
      role: m.role,
      // Security: never allow client-supplied assistant messages to impersonate tool outputs;
      // drop non-text tool parts if someone attempts to forge tool results in user turns.
      parts:
        m.parts && m.parts.length > 0
          ? m.role === 'user'
            ? m.parts.filter((p) => p.type === 'text')
            : m.parts
          : m.content
            ? [{ type: 'text', text: m.content }]
            : [],
    })) as unknown as UIMessage[];
    const db = await getDb();

    // Ensure thread exists and belongs to current user
    let threadId = parsedBody.threadId;
    if (threadId) {
      const [existing] = await db
        .select()
        .from(chatThreads)
        .where(eq(chatThreads.id, threadId));
      if (!existing || existing.userId !== auth.user.id) {
        threadId = undefined;
      }
    }
    if (!threadId) {
      threadId = generateId('thr', 8);
      const firstText = extractLatestUserText(messages).slice(0, 60);
      await db.insert(chatThreads).values({
        id: threadId,
        userId: auth.user.id,
        title: firstText || 'New order chat',
        confirmationStage: 'NONE',
      });
    }

    const latestUserText = extractLatestUserText(messages);

    // Structured UI button confirmation never depends on LLM prose parsing!
    if (parsedBody.action === 'confirm_order' && parsedBody.confirmation_id) {
      const [threadRow] = await db
        .select()
        .from(chatThreads)
        .where(eq(chatThreads.id, threadId));
      const [cfmRow] = await db
        .select()
        .from(confirmations)
        .where(
          and(
            eq(confirmations.id, parsedBody.confirmation_id),
            eq(confirmations.userId, auth.user.id),
          ),
        );
      if (!cfmRow) {
        await logPolicyEvent(db, {
          userId: auth.user.id,
          source: 'genie',
          eventType: 'CONFIRMATION_REJECTED',
          toolName: 'confirm_order_button',
          targetId: parsedBody.confirmation_id,
          details: { reason: 'NOT_FOUND_OR_WRONG_USER' },
        }).catch(() => {});
        return NextResponse.json(
          {
            threadId,
            result: {
              error: true,
              code: 'CONFIRMATION_INVALID',
              message: 'Invalid confirmation_id. Call preview_order to obtain a valid token.',
            },
          },
          { status: 400 },
        );
      }
      const serverTotalInr = cfmRow.totalInr;
      const requiresHighValue =
        Boolean(cfmRow.requiresHighValueConfirm) || serverTotalInr > 2000;
      const exactAckMatches = parsedBody.acknowledged_total_inr === serverTotalInr;
      const currentStage: ConfirmationStage =
        threadRow?.confirmationStage === 'AWAITING_HIGH_VALUE_ACK' &&
        threadRow.activeConfirmationId === cfmRow.id
          ? 'AWAITING_HIGH_VALUE_ACK'
          : ((threadRow?.confirmationStage === 'AWAITING_HIGH_VALUE_ACK'
              ? 'AWAITING_FIRST_YES'
              : threadRow?.confirmationStage ?? 'NONE') as ConfirmationStage);

      const stageDecision = evaluatePlaceOrderStageLock({
        userText: `Confirmed order ${cfmRow.id}`,
        isStructuredButtonConfirm: true,
        requiresHighValue,
        currentStage,
        serverTotalInr,
        requestedHighValueConfirmed: requiresHighValue ? exactAckMatches : false,
      });
      if (!stageDecision.allowPlaceOrder) {
        await db
          .update(chatThreads)
          .set({
            confirmationStage: stageDecision.nextStage,
            activeConfirmationId: cfmRow.id,
            updatedAt: new Date(),
          })
          .where(eq(chatThreads.id, threadId));
        if (requiresHighValue) {
          await logPolicyEvent(db, {
            userId: auth.user.id,
            source: 'genie',
            eventType: 'HIGH_VALUE_BLOCKED',
            toolName: 'confirm_order_button',
            targetId: cfmRow.id,
            details: {
              total_inr: serverTotalInr,
              acknowledged_total_inr: parsedBody.acknowledged_total_inr ?? null,
            },
          }).catch(() => {});
        }
        return NextResponse.json(
          {
            threadId,
            result: {
              error: true,
              code: requiresHighValue
                ? 'HIGH_VALUE_CONFIRMATION_REQUIRED'
                : 'CONFIRMATION_REQUIRED',
              message: stageDecision.reason,
              confirmation_id: cfmRow.id,
              total_inr: serverTotalInr,
              next_stage: stageDecision.nextStage,
            },
          },
          { status: 428 },
        );
      }
      const order = await runPlaceOrder(
        { user: auth.user, source: 'genie' },
        {
          confirmation_id: cfmRow.id,
          high_value_confirmed: requiresHighValue ? exactAckMatches : false,
          acknowledged_total_inr: parsedBody.acknowledged_total_inr,
        },
      );
      await db
        .update(chatThreads)
        .set({
          confirmationStage: 'NONE',
          activeConfirmationId: null,
          updatedAt: new Date(),
        })
        .where(eq(chatThreads.id, threadId));
      return NextResponse.json({ threadId, result: order });
    }

    if (!isTokenLabConfigured()) {
      return NextResponse.json(
        {
          error: {
            code: 'INTERNAL_ERROR',
            message:
              'TOKENLAB_API_KEY is not configured in .env.local. Add it to enable live Genie chat, or test /restaurants, /security, /connect, and /mcp directly.',
          },
        },
        { status: 503 },
      );
    }

    // Run DB reads, IST/weather context, and batched advisory d3-flash scoring in parallel
    const [cart, prefs, cityCtx, rawDecisions] = await Promise.all([
      getCartDto(db, auth.user),
      getUserPreferences(db, auth.user.id),
      getCityContext(auth.user.city),
      evaluateTurnDecisions(latestUserText, true),
    ]);
    const decisions = {
      ...rawDecisions,
      confirm: cart.active_confirmation ? rawDecisions.confirm : null,
    };

    const cartSummaryText =
      cart.items.length === 0
        ? 'empty'
        : `${cart.restaurant?.name ?? ''} (${cart.restaurant?.id ?? ''}): ` +
          cart.items
            .map((i) => `${i.quantity}× ${i.name} [${i.dish_id}] ₹${i.line_total_inr}`)
            .join(', ') +
          ` | total ₹${cart.total_inr}` +
          (cart.active_confirmation
            ? ` | active confirmation_id=${cart.active_confirmation.confirmation_id}`
            : '');

    const preferencesSummaryText = prefs.usual
      ? `Usual: ${prefs.usual.dish_name} from ${prefs.usual.restaurant_name} (ordered ${prefs.usual.order_count}×)`
      : 'no past orders yet';

    const instructions = buildGenieInstructions({
      user: auth.user,
      cartSummaryText,
      preferencesSummaryText,
      contextBannerText: cityCtx.bannerText,
    });

    const collectedToolTraces: Array<{
      type: string;
      toolName: string;
      latencyMs: number;
      shield: string;
      ok: boolean;
    }> = [];

    const modelMessages = await convertToModelMessages(messages);

    // Persist user turn best-effort
    if (latestUserText) {
      await db.insert(chatMessages).values({
        id: generateId('msg', 8),
        threadId,
        role: 'user',
        partsJson: [{ type: 'text', text: latestUserText }],
      });
    }

    // Bounded timeouts: 20s per attempt × 2 attempts = 40s max < 48s client abort
    const uiStream = createUIMessageStream({
      execute: async ({ writer }) => {
        let streamClosed = false;
        const safeWrite = (chunk: Parameters<typeof writer.write>[0]) => {
          if (streamClosed || req.signal.aborted) return;
          try {
            writer.write(chunk);
          } catch {
            streamClosed = true;
          }
        };

        const tools = buildGenieToolSet({
          user: auth.user,
          threadId,
          latestUserText,
          isStructuredButtonConfirm: false,
          onToolTrace: (entry) => {
            collectedToolTraces.push({
              type: `tool-${entry.toolName}`,
              toolName: entry.toolName,
              latencyMs: entry.latencyMs,
              shield: entry.shield,
              ok: entry.ok,
            });
          },
          onCartChanged: (toolName) => {
            safeWrite({
              type: 'data-twiggy-cart-dirty',
              data: { toolName, ts: Date.now() },
              transient: true,
            });
          },
        });

        const heartbeat = setInterval(() => {
          safeWrite({
            type: 'data-twiggy-ping',
            data: { ts: Date.now() },
            transient: true,
          });
        }, 4_000);

        const runWithModel = (useFallback: boolean, attemptSignal: AbortSignal) => {
          const { model, modelId } = getGenieLanguageModel(useFallback);
          return {
            modelId,
            result: streamText({
              model,
              instructions,
              messages: modelMessages,
              tools,
              abortSignal: attemptSignal,
              stopWhen: isStepCount(6),
              onFinish: async ({ text }) => {
                const partsToSave: Array<Record<string, unknown>> = [];
                for (const tr of collectedToolTraces) {
                  partsToSave.push(tr);
                }
                if (text) {
                  partsToSave.push({ type: 'text', text });
                }
                if (partsToSave.length > 0) {
                  await db
                    .insert(chatMessages)
                    .values({
                      id: generateId('msg', 8),
                      threadId,
                      role: 'assistant',
                      partsJson: partsToSave,
                    })
                    .catch(() => {});
                }
              },
            }),
          };
        };

        try {
          const attempts: Array<boolean> = [false, true];
          for (const useFallback of attempts) {
            let emittedOutput = false;
            let retryWithFallback = false;
            let rawStreamError: unknown = null;
            const bufferedStartChunks: Array<Parameters<typeof writer.write>[0]> = [];

            const attemptController = new AbortController();
            const onReqAbort = () => attemptController.abort(req.signal.reason);
            req.signal.addEventListener('abort', onReqAbort, { once: true });
            const timeoutHandle = setTimeout(() => {
              attemptController.abort(new Error('LLM stream timeout after 20s'));
            }, 20_000);

            try {
              const active = runWithModel(useFallback, attemptController.signal);
              safeWrite({
                type: 'data-twiggy-meta',
                data: { model: active.modelId, fallback: useFallback },
                transient: true,
              });
              const stream = toUIMessageStream({
                stream: active.result.stream,
                onError: (err) => {
                  rawStreamError = err;
                  return err instanceof Error ? err.message : String(err);
                },
              });
              const reader = stream.getReader();
              try {
                for (;;) {
                  const { done, value: chunk } = await readWithAbort(
                    reader.read(),
                    attemptController.signal,
                  );
                  if (done) break;
                  if (chunk.type === 'error') {
                    const reason = rawStreamError ?? chunk.errorText;
                    if (!useFallback && !emittedOutput && isRetryableModelError(reason)) {
                      retryWithFallback = true;
                      await reader.cancel().catch(() => {});
                      break;
                    }
                    for (const b of bufferedStartChunks) safeWrite(b);
                    bufferedStartChunks.length = 0;
                    safeWrite(chunk);
                    return;
                  }
                  if (!emittedOutput && (chunk.type === 'start' || chunk.type === 'start-step')) {
                    bufferedStartChunks.push(chunk);
                    continue;
                  }
                  if (
                    chunk.type === 'text-delta' ||
                    chunk.type === 'tool-input-start' ||
                    chunk.type === 'tool-output-available'
                  ) {
                    emittedOutput = true;
                  }
                  if (bufferedStartChunks.length > 0) {
                    for (const b of bufferedStartChunks) safeWrite(b);
                    bufferedStartChunks.length = 0;
                  }
                  safeWrite(chunk);
                }
              } finally {
                reader.releaseLock();
              }
              if (!retryWithFallback) {
                for (const b of bufferedStartChunks) safeWrite(b);
                return;
              }
            } catch (err) {
              if (!useFallback && !emittedOutput && isRetryableModelError(err)) {
                continue;
              }
              safeWrite({
                type: 'error',
                errorText:
                  err instanceof Error
                    ? err.message
                    : 'Genie encountered an upstream model error. Please retry.',
              });
              return;
            } finally {
              clearTimeout(timeoutHandle);
              req.signal.removeEventListener('abort', onReqAbort);
            }
          }
        } finally {
          streamClosed = true;
          clearInterval(heartbeat);
        }
      },
    });

    const response = createUIMessageStreamResponse({ stream: uiStream });
    response.headers.set('Cache-Control', 'no-cache, no-transform');
    response.headers.set('X-Accel-Buffering', 'no');
    response.headers.set('X-Twiggy-Thread-Id', threadId);
    response.headers.set('X-Twiggy-Model', PRIMARY_GENIE_MODEL);
    response.headers.set('X-Twiggy-Fallback-Model', FALLBACK_GENIE_MODEL);
    if (decisions.confirm || decisions.ambiguous || decisions.injection) {
      response.headers.set(
        'X-Twiggy-Decisions',
        JSON.stringify({
          confirm: decisions.confirm?.prob ?? null,
          ambiguous: decisions.ambiguous?.prob ?? null,
          injection: decisions.injection?.prob ?? null,
          model:
            decisions.confirm?.model ??
            decisions.ambiguous?.model ??
            decisions.injection?.model ??
            null,
        }),
      );
    }
    return response;
  } catch (err) {
    return handleRouteError(err);
  }
}
