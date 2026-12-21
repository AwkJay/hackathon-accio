// REQ:M4
// REQ:M5
// REQ:BONUS.HINGLISH
export type ConfirmationStage =
  | 'NONE'
  | 'AWAITING_FIRST_YES'
  | 'AWAITING_HIGH_VALUE_ACK';

const NEGATION_PATTERN =
  /\b(no|not|don't|dont|do not|never|wait|stop|hold|cancel|nahi|nahin|mat|ruko|thoda ruko|rehne do|band karo)\b/i;

const AFFIRMATIVE_PATTERN =
  /\b(yes|yeah|yep|yup|confirm|confirmed|go ahead|place it|place order|proceed|order it|approve|haan|ha|han|pakka|kar do|kardo|bhej do|bhejdo|chalo order|done)\b/i;

export function isExplicitAffirmativeMessage(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;
  // Negation ALWAYS wins over any positive substring ("don't confirm", "nahi ruko")
  if (NEGATION_PATTERN.test(cleaned)) return false;
  // Questions asking about ordering are not confirmations
  if (cleaned.endsWith('?')) return false;
  return AFFIRMATIVE_PATTERN.test(cleaned);
}

export interface StageLockDecision {
  allowPlaceOrder: boolean;
  forceHighValueConfirmed: boolean;
  nextStage: ConfirmationStage;
  reason?: string;
}

/**
 * Server-side confirmation stage lock for Genie (Trap #24).
 * Prevents a hallucinating LLM from passing `high_value_confirmed: true`
 * on the user's FIRST "yes" for orders strictly above ₹2,000.
 */
export function evaluatePlaceOrderStageLock(input: {
  userText: string;
  isStructuredButtonConfirm: boolean;
  requiresHighValue: boolean;
  currentStage: ConfirmationStage;
  serverTotalInr: number;
  requestedHighValueConfirmed?: boolean;
}): StageLockDecision {
  const affirmed =
    input.isStructuredButtonConfirm || isExplicitAffirmativeMessage(input.userText);

  if (!affirmed) {
    return {
      allowPlaceOrder: false,
      forceHighValueConfirmed: false,
      nextStage: input.currentStage === 'NONE' ? 'AWAITING_FIRST_YES' : input.currentStage,
      reason:
        'User has not explicitly confirmed placing this order yet. Show the preview and ask for explicit confirmation first.',
    };
  }

  if (!input.requiresHighValue) {
    return {
      allowPlaceOrder: true,
      forceHighValueConfirmed: false,
      nextStage: 'NONE',
    };
  }

  // > ₹2,000 strictly requires TWO separate affirmative turns (or explicit second button click)
  if (input.currentStage !== 'AWAITING_HIGH_VALUE_ACK') {
    return {
      allowPlaceOrder: false,
      forceHighValueConfirmed: false,
      nextStage: 'AWAITING_HIGH_VALUE_ACK',
      reason: `High-value safety lock: this order totals ₹${input.serverTotalInr} (> ₹2,000). Ask the user a SECOND explicit confirmation quoting the exact total ₹${input.serverTotalInr} before placing the order.`,
    };
  }

  // In AWAITING_HIGH_VALUE_ACK + user affirmed again -> allow!
  return {
    allowPlaceOrder: true,
    forceHighValueConfirmed: Boolean(input.requestedHighValueConfirmed ?? true),
    nextStage: 'NONE',
  };
}
