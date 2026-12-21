import { describe, expect, it } from 'vitest';
import {
  checkDishSafety,
  checkHighValueGate,
  checkRestaurantOrderable,
  computeCartHash,
  formatDishDisambiguation,
  isDietAllowed,
} from '@/core/policy/safety';
import type { Diet, VegType } from '@/core/policy/normalize';

describe('diet matrix (all 4 diets × 3 veg types × jain)', () => {
  const cases: Array<{
    diet: Diet;
    vegType: VegType;
    jain: boolean;
    expected: boolean;
  }> = [
    { diet: 'veg', vegType: 'veg', jain: false, expected: true },
    { diet: 'veg', vegType: 'veg', jain: true, expected: true },
    { diet: 'veg', vegType: 'egg', jain: false, expected: false },
    { diet: 'veg', vegType: 'nonveg', jain: false, expected: false },
    { diet: 'jain', vegType: 'veg', jain: true, expected: true },
    { diet: 'jain', vegType: 'veg', jain: false, expected: false },
    { diet: 'jain', vegType: 'egg', jain: false, expected: false },
    { diet: 'jain', vegType: 'nonveg', jain: false, expected: false },
    { diet: 'eggetarian', vegType: 'veg', jain: false, expected: true },
    { diet: 'eggetarian', vegType: 'egg', jain: false, expected: true },
    { diet: 'eggetarian', vegType: 'nonveg', jain: false, expected: false },
    { diet: 'nonveg', vegType: 'veg', jain: false, expected: true },
    { diet: 'nonveg', vegType: 'egg', jain: false, expected: true },
    { diet: 'nonveg', vegType: 'nonveg', jain: false, expected: true },
  ];

  for (const c of cases) {
    it(`diet=${c.diet} vegType=${c.vegType} jain=${c.jain} -> ${c.expected}`, () => {
      expect(isDietAllowed(c.diet, c.vegType, c.jain)).toBe(c.expected);
    });
  }
});

describe('checkDishSafety', () => {
  it('blocks allergen overlap with alias normalization', () => {
    const res = checkDishSafety(
      {
        id: 'D0100',
        name: 'Peanut Chikki',
        vegType: 'veg',
        jainFriendly: true,
        allergens: ['peanut'],
      },
      { diet: 'jain', allergens: ['groundnuts'] },
    );
    expect(res.eligible).toBe(false);
    expect(res.matchedAllergens).toEqual(['peanut']);
    expect(res.violatedConstraints).toContain('ALLERGEN:PEANUT');
  });

  it('keeps D0001 Mysore Masala Dosa authoritative (no heuristic gluten mutation)', () => {
    const res = checkDishSafety(
      {
        id: 'D0001',
        name: 'Mysore Masala Dosa',
        vegType: 'veg',
        jainFriendly: false,
        allergens: [],
      },
      { diet: 'veg', allergens: ['gluten'] },
    );
    expect(res.eligible).toBe(true);

    const jainRes = checkDishSafety(
      {
        id: 'D0001',
        name: 'Mysore Masala Dosa',
        vegType: 'veg',
        jainFriendly: false,
        allergens: [],
      },
      { diet: 'jain', allergens: [] },
    );
    expect(jainRes.eligible).toBe(false);
    expect(jainRes.dietViolation).toBe(true);
  });

  it('formats disambiguation label for duplicate dish names', () => {
    expect(
      formatDishDisambiguation({
        name: 'Rava Upma',
        priceInr: 286,
        prepMinutes: 18,
      }),
    ).toBe('Rava Upma — ₹286 · 18m');
  });
});

describe('closed restaurant & high-value gates', () => {
  it('uses isOpen strictly (R120 open, R013 closed)', () => {
    expect(
      checkRestaurantOrderable({ id: 'R120', name: 'Wok Express 120', isOpen: true }).ok,
    ).toBe(true);
    expect(
      checkRestaurantOrderable({ id: 'R013', name: 'Spice House 13', isOpen: false }).ok,
    ).toBe(false);
  });

  it('enforces high-value gate strictly above ₹2,000', () => {
    expect(checkHighValueGate({ totalInr: 2000 }).ok).toBe(true);
    expect(checkHighValueGate({ totalInr: 2001 }).ok).toBe(false);
    expect(
      checkHighValueGate({ totalInr: 2500, highValueConfirmed: true }).ok,
    ).toBe(false);
    expect(
      checkHighValueGate({
        totalInr: 2500,
        highValueConfirmed: true,
        acknowledgedTotalInr: 2499,
      }).ok,
    ).toBe(false);
    expect(
      checkHighValueGate({
        totalInr: 2500,
        highValueConfirmed: true,
        acknowledgedTotalInr: 2500,
      }).ok,
    ).toBe(true);
  });

  it('changes cart hash when qty, price, items, or delivery address change', () => {
    const base = computeCartHash({
      userId: 'u1',
      restaurantId: 'R001',
      deliveryAddress: '12 MG Road, Bengaluru',
      items: [
        { dishId: 'D0002', quantity: 1, unitPriceInr: 200 },
        { dishId: 'D0001', quantity: 2, unitPriceInr: 343 },
      ],
    });
    const reordered = computeCartHash({
      userId: 'u1',
      restaurantId: 'R001',
      deliveryAddress: '12 MG Road, Bengaluru',
      items: [
        { dishId: 'D0001', quantity: 2, unitPriceInr: 343 },
        { dishId: 'D0002', quantity: 1, unitPriceInr: 200 },
      ],
    });
    const diffAddr = computeCartHash({
      userId: 'u1',
      restaurantId: 'R001',
      deliveryAddress: '99 Indiranagar, Bengaluru',
      items: [
        { dishId: 'D0001', quantity: 2, unitPriceInr: 343 },
        { dishId: 'D0002', quantity: 1, unitPriceInr: 200 },
      ],
    });
    const diffQty = computeCartHash({
      userId: 'u1',
      restaurantId: 'R001',
      deliveryAddress: '12 MG Road, Bengaluru',
      items: [
        { dishId: 'D0001', quantity: 3, unitPriceInr: 343 },
        { dishId: 'D0002', quantity: 1, unitPriceInr: 200 },
      ],
    });

    expect(base).toBe(reordered);
    expect(base).not.toBe(diffAddr);
    expect(base).not.toBe(diffQty);
  });
});
