import { describe, expect, it } from 'vitest';
import {
  calculateDeliveryFeeInr,
  estimateEta,
  getCityCentroid,
  haversineKm,
} from '@/core/eta/eta';
import {
  canCancelStatus,
  computeTargetStatus,
  getMissingTransitions,
  getNextStatusEtaSeconds,
} from '@/core/orders/simulator';
import {
  checkDishForGroup,
  computeGroupAllergenIntersection,
} from '@/core/group/intersection';

describe('ETA & delivery fee', () => {
  it('computes deterministic ETA with road factor 1.3 and 20 km/h', () => {
    const center = getCityCentroid('Bengaluru');
    const sameSpot = estimateEta(12, center, center);
    expect(sameSpot.travelMinutes).toBe(5);
    expect(sameSpot.totalEtaMinutes).toBe(17);

    const nearby = { lat: center.lat + 0.02, lng: center.lng + 0.02 };
    expect(haversineKm(center, nearby)).toBeGreaterThan(2);
    const eta = estimateEta(10, center, nearby);
    expect(eta.totalEtaMinutes).toBeGreaterThan(15);
  });

  it('keeps Intent 1 D2114 (₹272) under ₹300 total with free delivery >= ₹250', () => {
    expect(calculateDeliveryFeeInr(0)).toBe(0);
    expect(calculateDeliveryFeeInr(200)).toBe(25);
    expect(calculateDeliveryFeeInr(250)).toBe(0);
    expect(272 + calculateDeliveryFeeInr(272)).toBe(272);
  });
});

describe('deterministic order simulator', () => {
  const placedAt = new Date('2026-12-21T12:00:00.000Z');

  it('transitions at 0/15/40/80/120s thresholds', () => {
    expect(
      computeTargetStatus(placedAt, 1, 'PLACED', new Date(placedAt.getTime() + 10_000)),
    ).toBe('PLACED');
    expect(
      computeTargetStatus(placedAt, 1, 'PLACED', new Date(placedAt.getTime() + 15_000)),
    ).toBe('ACCEPTED');
    expect(
      computeTargetStatus(placedAt, 1, 'PLACED', new Date(placedAt.getTime() + 45_000)),
    ).toBe('PREPARING');
    expect(
      computeTargetStatus(placedAt, 1, 'PLACED', new Date(placedAt.getTime() + 85_000)),
    ).toBe('OUT_FOR_DELIVERY');
    expect(
      computeTargetStatus(placedAt, 1, 'PLACED', new Date(placedAt.getTime() + 125_000)),
    ).toBe('DELIVERED');
  });

  it('returns skipped intermediate transitions and respects cancellation states', () => {
    const missing = getMissingTransitions('PLACED', 'PREPARING', placedAt, 1);
    expect(missing.map((m) => m.status)).toEqual(['ACCEPTED', 'PREPARING']);
    expect(canCancelStatus('PLACED')).toBe(true);
    expect(canCancelStatus('ACCEPTED')).toBe(true);
    expect(canCancelStatus('PREPARING')).toBe(true);
    expect(canCancelStatus('OUT_FOR_DELIVERY')).toBe(false);
    expect(canCancelStatus('DELIVERED')).toBe(false);
    expect(canCancelStatus('CANCELLED')).toBe(false);
    expect(
      getNextStatusEtaSeconds(placedAt, 1, 'PLACED', new Date(placedAt.getTime() + 5_000)),
    ).toBe(10);
  });
});

describe('group allergen intersection', () => {
  it('takes strictest diet and union of all member allergens', () => {
    const policy = computeGroupAllergenIntersection([
      { name: 'Meera', diet: 'nonveg', allergens: ['shellfish'] },
      { name: 'Priya', diet: 'veg', allergens: ['peanuts'] },
      { name: 'Arjun', diet: 'jain', allergens: ['gluten'] },
    ]);
    expect(policy.strictestDiet).toBe('jain');
    expect(policy.unionAllergens).toEqual(['gluten', 'peanut', 'shellfish']);

    const check = checkDishForGroup(
      {
        id: 'D1',
        name: 'Peanut Chikki',
        vegType: 'veg',
        jainFriendly: true,
        allergens: ['peanut'],
      },
      [
        { name: 'Meera', diet: 'nonveg', allergens: ['shellfish'] },
        { name: 'Priya', diet: 'veg', allergens: ['peanuts'] },
      ],
    );
    expect(check.safeForEveryone).toBe(false);
    expect(check.conflictingMembers.map((m) => m.name)).toEqual(['Priya']);
  });
});
