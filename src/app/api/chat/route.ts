import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { eq } from 'drizzle-orm';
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
import { getDb } from '@/db/client';
import { confirmations, chatMessages, chatThreads } from '@/db/schema';
import { runPlaceOrder } from '@/mcp/register-tools';
import { requireAuth } from '@/lib/auth-guard';
import { generateId } from '@/lib/crypto';
import { handleRouteError } from '@/lib/http';
import { getCartDto } from '@/services/cart.service';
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
    const body = (await req.json()) as ChatRequestBody;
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
        .where(eq(confirmations.id, body.confirmation_id.trim()));
      const serverTotalInr = cfmRow?.totalInr ?? 0;
      const requiresHighValue =
        Boolean(cfmRow?.requiresHighValueConfirm) || serverTotalInr > 2000;
      const stageDecision = evaluatePlaceOrderStageLock({
        userText: `Confirmed order ${body.confirmation_id}`,
        isStructuredButtonConfirm: true,
        requiresHighValue,
        currentStage: (threadRow?.confirmationStage ?? 'NONE') as ConfirmationStage,
        serverTotalInr,
        requestedHighValueConfirmed: Boolean(body.acknowledged_total_inr),
      });
      if (!stageDecision.allowPlaceOrder) {
        await db
          .update(chatThreads)
          .set({
            confirmationStage: stageDecision.nextStage,
            activeConfirmationId: cfmRow?.id ?? null,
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
              confirmation_id: body.confirmation_id,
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
          confirmation_id: body.confirmation_id,
          high_value_confirmed: stageDecision.forceHighValueConfirmed,
          acknowledged_total_inr: stageDecision.forceHighValueConfirmed
            ? serverTotalInr
            : body.acknowledged_total_inr,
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

    const [cart, prefs] = await Promise.all([
      getCartDto(db, auth.user),
      getUserPreferences(db, auth.user.id),
    ]);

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

    // Advisory d3-flash / Clef decision telemetry (graceful null fallback)
    const decisions = await evaluateTurnDecisions(
      latestUserText,
      Boolean(cart.active_confirmation),
    );

    const instructions = buildGenieInstructions({
      user: auth.user,
      cartSummaryText,
      preferencesSummaryText,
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

    let active;
    try {
      active = runWithModel(false);
    } catch (err) {
      if (isRetryableModelError(err)) {
        active = runWithModel(true);
      } else {
        throw err;
      }
    }

    const uiStream = toUIMessageStream({ stream: active.result.stream });
    const response = createUIMessageStreamResponse({ stream: uiStream });
    response.headers.set('X-Twiggy-Thread-Id', threadId);
    response.headers.set('X-Twiggy-Model', active.modelId || PRIMARY_GENIE_MODEL);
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
