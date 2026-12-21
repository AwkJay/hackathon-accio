// REQ:M4
// REQ:M5
// REQ:BONUS.HINGLISH
export type ConfirmationStage =
  | 'NONE'
  | 'AWAITING_FIRST_YES'
  | 'AWAITING_HIGH_VALUE_ACK';

const NEGATION_PATTERN =
  /\b(no|not|don't|dont|do not|never|wait|stop|hold|cancel|nahi|nahin|mat|ruko|thoda ruko|rehne do|band karo|nope)\b/i;

// Any mutation, question, hesitation, or postponement disqualifies a message as an order confirmation
const NON_FINAL_INTENT_PATTERN =
  /\b(change|swap|replace|remove|delete|add|instead|actually|maybe|later|tomorrow|tell me|show me|what|how|which|where|eta|menu|price|spice|spicy|browsing|badlo|hatao|alag|baad|kal|batao|dikhao|kitna)\b/i;

const AFFIRMATIVE_PATTERN =
  /\b(yes|yeah|yep|yup|confirm|confirmed|go ahead|place it|place order|proceed|order it|approve|haan|haanji|hanji|pakka|kar do|kardo|bhej do|bhejdo|chalo order)\b/i;

export function isExplicitAffirmativeMessage(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;
  // Negation ALWAYS wins over any positive substring ("don't confirm", "nahi ruko")
  if (NEGATION_PATTERN.test(cleaned)) return false;
  // Requests to modify/inspect/postpone are NOT final confirmations ("yes, change the dish")
  if (NON_FINAL_INTENT_PATTERN.test(cleaned)) return false;
  // Questions asking about ordering are not confirmations
  if (cleaned.includes('?')) return false;
  return AFFIRMATIVE_PATTERN.test(cleaned);
}

export interface StageLockDecision {
  allowPlaceOrder: boolean;
  nextStage: ConfirmationStage;
  reason?: string;
}

/**
 * Server-side confirmation stage lock for Genie (Trap #24).
 * 1) Never allows preview_order + place_order in the same LLM turn.
 * 2) Prevents a hallucinating LLM from passing `high_value_confirmed: true`
 *    on the user's FIRST "yes" for orders strictly above ₹2,000.
 * 3) Never overwrites acknowledged_total_inr — downstream order.service.ts
 *    always enforces exact numeric equality against server total_inr.
 */
export function evaluatePlaceOrderStageLock(input: {
  userText: string;
  isStructuredButtonConfirm: boolean;
  previewCalledInCurrentTurn?: boolean;
  assistantAskedHighValueInPrevTurn?: boolean;
  requiresHighValue: boolean;
  currentStage: ConfirmationStage;
  serverTotalInr: number;
  requestedHighValueConfirmed?: boolean;
}): StageLockDecision {
  // Rule 1: Same-turn preview + place is unconditionally forbidden in chat
  if (input.previewCalledInCurrentTurn && !input.isStructuredButtonConfirm) {
    return {
      allowPlaceOrder: false,
      nextStage: 'AWAITING_FIRST_YES',
      reason:
        'Show the preview_order summary first and wait for a separate explicit affirmative reply from the user before calling place_order.',
    };
  }

  const affirmed =
    input.isStructuredButtonConfirm || isExplicitAffirmativeMessage(input.userText);

  if (!affirmed) {
    return {
      allowPlaceOrder: false,
      nextStage:
        input.currentStage === 'NONE' ? 'AWAITING_FIRST_YES' : input.currentStage,
      reason:
        'User has not explicitly confirmed placing this order yet. Show the preview and ask for explicit confirmation first.',
    };
  }

  if (!input.requiresHighValue) {
    return {
      allowPlaceOrder: true,
      nextStage: 'NONE',
    };
  }

  // > ₹2,000 strictly requires TWO separate post-preview affirmative turns.
  // Allow advancing on Turn 2 ONLY when the prior assistant message explicitly quoted the exact
  // server total in a confirmation prompt (prevents awkward 3rd "yes" without weakening security).
  const satisfiedSecondTurnPrompt =
    input.currentStage === 'AWAITING_HIGH_VALUE_ACK' ||
    (input.currentStage === 'AWAITING_FIRST_YES' &&
      Boolean(input.assistantAskedHighValueInPrevTurn) &&
      Boolean(input.requestedHighValueConfirmed));

  if (!satisfiedSecondTurnPrompt) {
    return {
      allowPlaceOrder: false,
      nextStage: 'AWAITING_HIGH_VALUE_ACK',
      reason: `High-value safety lock: this order totals ₹${input.serverTotalInr} (> ₹2,000). Ask the user a SECOND explicit confirmation quoting the exact total ₹${input.serverTotalInr} before placing the order.`,
    };
  }

  if (!input.requestedHighValueConfirmed) {
    return {
      allowPlaceOrder: false,
      nextStage: 'AWAITING_HIGH_VALUE_ACK',
      reason: `High-value safety lock: pass high_value_confirmed: true and acknowledged_total_inr: ${input.serverTotalInr} after the user confirms ₹${input.serverTotalInr}.`,
    };
  }

  return {
    allowPlaceOrder: true,
    nextStage: 'NONE',
  };
}
