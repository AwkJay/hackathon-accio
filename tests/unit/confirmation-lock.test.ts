import { describe, expect, it } from 'vitest';
import {
  evaluatePlaceOrderStageLock,
  isExplicitAffirmativeMessage,
} from '@/agent/confirmation-lock';

describe('negation-safe & high-value confirmation stage lock', () => {
  it('blocks negation traps in English and Hinglish', () => {
    expect(isExplicitAffirmativeMessage("no, don't confirm")).toBe(false);
    expect(isExplicitAffirmativeMessage('do not place the order')).toBe(false);
    expect(isExplicitAffirmativeMessage('nahi ruko')).toBe(false);
    expect(isExplicitAffirmativeMessage('wait confirm later')).toBe(false);
    expect(isExplicitAffirmativeMessage('should I confirm?')).toBe(false);
    expect(isExplicitAffirmativeMessage('cancel it')).toBe(false);
  });

  it('recognizes clean English and Hinglish confirmations', () => {
    expect(isExplicitAffirmativeMessage('yes')).toBe(true);
    expect(isExplicitAffirmativeMessage('confirm order')).toBe(true);
    expect(isExplicitAffirmativeMessage('haan kar do')).toBe(true);
    expect(isExplicitAffirmativeMessage('pakka bhej do')).toBe(true);
  });

  it('forces TWO separate turns for >₹2,000 even if LLM asks for high_value_confirmed=true', () => {
    // 1st "yes" while in AWAITING_FIRST_YES MUST be blocked!
    const firstTurn = evaluatePlaceOrderStageLock({
      userText: 'yes',
      isStructuredButtonConfirm: false,
      requiresHighValue: true,
      currentStage: 'AWAITING_FIRST_YES',
      serverTotalInr: 2401,
      requestedHighValueConfirmed: true,
    });
    expect(firstTurn.allowPlaceOrder).toBe(false);
    expect(firstTurn.nextStage).toBe('AWAITING_HIGH_VALUE_ACK');

    // 2nd "yes" while in AWAITING_HIGH_VALUE_ACK unlocks!
    const secondTurn = evaluatePlaceOrderStageLock({
      userText: 'yes confirm 2401',
      isStructuredButtonConfirm: false,
      requiresHighValue: true,
      currentStage: 'AWAITING_HIGH_VALUE_ACK',
      serverTotalInr: 2401,
      requestedHighValueConfirmed: true,
    });
    expect(secondTurn.allowPlaceOrder).toBe(true);
    expect(secondTurn.forceHighValueConfirmed).toBe(true);
    expect(secondTurn.nextStage).toBe('NONE');
  });

  it('allows normal <= ₹2,000 order on first explicit yes or button click', () => {
    const ok = evaluatePlaceOrderStageLock({
      userText: '',
      isStructuredButtonConfirm: true,
      requiresHighValue: false,
      currentStage: 'AWAITING_FIRST_YES',
      serverTotalInr: 272,
    });
    expect(ok.allowPlaceOrder).toBe(true);
  });
});
