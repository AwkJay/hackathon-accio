import { describe, expect, it } from 'vitest';
import {
  normalizeAllergen,
  normalizeAllergens,
  normalizeBudget,
  normalizeCity,
  normalizeDiet,
} from '@/core/policy/normalize';
import { EvalTokenRequestSchema } from '@/core/schemas';

describe('normalize aliases', () => {
  it('normalizes city aliases', () => {
    expect(normalizeCity('Bangalore')).toBe('Bengaluru');
    expect(normalizeCity('  BLR  ')).toBe('Bengaluru');
    expect(normalizeCity('Bombay')).toBe('Mumbai');
    expect(normalizeCity('New Delhi')).toBe('Delhi');
    expect(normalizeCity('Madras')).toBe('Chennai');
    expect(normalizeCity('hyd')).toBe('Hyderabad');
    expect(normalizeCity('Poona')).toBe('Pune');
    expect(normalizeCity('Atlantis')).toBeNull();
  });

  it('normalizes diet aliases', () => {
    expect(normalizeDiet('non-veg')).toBe('nonveg');
    expect(normalizeDiet('non_veg')).toBe('nonveg');
    expect(normalizeDiet('vegetarian')).toBe('veg');
    expect(normalizeDiet('egg')).toBe('eggetarian');
    expect(normalizeDiet('eggitarian')).toBe('eggetarian');
    expect(normalizeDiet('jain')).toBe('jain');
    expect(normalizeDiet('keto')).toBeNull();
  });

  it('normalizes allergens and expands generic nuts safely', () => {
    expect(normalizeAllergen('peanuts')).toEqual(['peanut']);
    expect(normalizeAllergen('groundnuts')).toEqual(['peanut']);
    expect(normalizeAllergen('nuts')).toEqual(['peanut', 'tree_nut']);
    expect(normalizeAllergen('lactose')).toEqual(['dairy']);
    expect(normalizeAllergen('prawns')).toEqual(['shellfish']);
    expect(normalizeAllergen('soya')).toEqual(['soy']);
    expect(normalizeAllergens(['Peanuts', 'peanut', 'Milk'])).toEqual([
      'dairy',
      'peanut',
    ]);
    // Preserves unknown allergen lowercase (fail safe)
    expect(normalizeAllergen('Sesame')).toEqual(['sesame']);
  });

  it('coerces and defaults budget', () => {
    expect(normalizeBudget(undefined)).toBe(500);
    expect(normalizeBudget(null)).toBe(500);
    expect(normalizeBudget('750')).toBe(750);
    expect(normalizeBudget(-10)).toBe(500);
    expect(normalizeBudget(999999)).toBe(100000);
  });

  it('parses EvalTokenRequestSchema with real judge alias payloads', () => {
    const parsed = EvalTokenRequestSchema.parse({
      diet: 'non-veg',
      allergens: ['peanuts', 'prawns'],
      city: 'Bangalore',
      budget: '650',
    });
    expect(parsed).toEqual({
      diet: 'nonveg',
      allergens: ['peanut', 'shellfish'],
      city: 'Bengaluru',
      budget: 650,
    });

    const defaults = EvalTokenRequestSchema.parse({ diet: 'eggetarian' });
    expect(defaults).toEqual({
      diet: 'eggetarian',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
  });
});
