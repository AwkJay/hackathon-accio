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
import { getCartDto } from '@/services/cart.service';
import { getCityContext } from '@/services/context.service';
import { getUserPreferences } from '@/services/preferences.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// REQ:M4
// REQ:G1
// REQ:G2
interface ChatRequestBody {
  messages?: UIMessage[];
  threadId?: string;
  action?: 'confirm_order';
  confirmation_id?: string;
  acknowledged_total_inr?: number;
}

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
    const body = (await readJsonBody(req)) as ChatRequestBody;
    const db = await getDb();

    // Ensure thread exists and belongs to current user
    let threadId = body.threadId;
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
      const firstText = extractLatestUserText(body.messages ?? []).slice(0, 60);
      await db.insert(chatThreads).values({
        id: threadId,
        userId: auth.user.id,
        title: firstText || 'New order chat',
        confirmationStage: 'NONE',
      });
    }

    const messages = body.messages ?? [];
    const latestUserText = extractLatestUserText(messages);

    // Structured UI button confirmation never depends on LLM prose parsing!
    if (body.action === 'confirm_order' && body.confirmation_id) {
      const [threadRow] = await db
        .select()
        .from(chatThreads)
        .where(eq(chatThreads.id, threadId));
      const [cfmRow] = await db
        .select()
        .from(confirmations)
        .where(
          and(
            eq(confirmations.id, body.confirmation_id.trim()),
            eq(confirmations.userId, auth.user.id),
          ),
        );
      if (!cfmRow) {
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
      const exactAckMatches = body.acknowledged_total_inr === serverTotalInr;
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
          acknowledged_total_inr: body.acknowledged_total_inr,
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

    const tools = buildGenieToolSet({
      user: auth.user,
      threadId,
      latestUserText,
      isStructuredButtonConfirm: false,
    });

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

    const runWithModel = (useFallback: boolean) => {
      const { model, modelId } = getGenieLanguageModel(useFallback);
      return {
        modelId,
        result: streamText({
          model,
          instructions,
          messages: modelMessages,
          tools,
          stopWhen: isStepCount(8),
          onFinish: async ({ text }) => {
            if (text) {
              await db
                .insert(chatMessages)
                .values({
                  id: generateId('msg', 8),
                  threadId,
                  role: 'assistant',
                  partsJson: [{ type: 'text', text }],
                })
                .catch(() => {});
            }
          },
        }),
      };
    };

    // Real async fallback:
    // - Buffers start/start-step chunks until first real content delta so retries never duplicate start events.
    // - Supplies `onError` to `toUIMessageStream` because AI SDK v7 otherwise redacts errors to "An error occurred.",
    //   which would hide retryable 429/503/timeout failures from `isRetryableModelError()`.
    const uiStream = createUIMessageStream({
      execute: async ({ writer }) => {
        const attempts: Array<boolean> = [false, true];
        for (const useFallback of attempts) {
          let emittedOutput = false;
          let retryWithFallback = false;
          let rawStreamError: unknown = null;
          const bufferedStartChunks: Array<Parameters<typeof writer.write>[0]> = [];

          try {
            const active = runWithModel(useFallback);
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
                const { done, value: chunk } = await reader.read();
                if (done) break;
                if (chunk.type === 'error') {
                  const reason = rawStreamError ?? chunk.errorText;
                  if (!useFallback && !emittedOutput && isRetryableModelError(reason)) {
                    retryWithFallback = true;
                    await reader.cancel().catch(() => {});
                    break;
                  }
                  for (const b of bufferedStartChunks) writer.write(b);
                  bufferedStartChunks.length = 0;
                  writer.write(chunk);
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
                  for (const b of bufferedStartChunks) writer.write(b);
                  bufferedStartChunks.length = 0;
                }
                writer.write(chunk);
              }
            } finally {
              reader.releaseLock();
            }
            if (!retryWithFallback) {
              for (const b of bufferedStartChunks) writer.write(b);
              return;
            }
          } catch (err) {
            if (!useFallback && !emittedOutput && isRetryableModelError(err)) {
              continue;
            }
            throw err;
          }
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
