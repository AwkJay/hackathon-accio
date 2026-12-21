import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDbContext, type DbContext } from '@/db/client';
import { seedDatabase } from '../../scripts/seed';
import {
  createEvalToken,
  createPersonalApiToken,
  getUserByApiToken,
  getUserBySessionToken,
  loginUser,
  revokeApiToken,
  signupUser,
} from '@/services/auth.service';
import { EvalTokenRequestSchema } from '@/core/schemas';

let ctx: DbContext;

beforeAll(async () => {
  ctx = await createDbContext({ pgliteDataDir: null, autoMigrate: true });
  await seedDatabase(ctx.db);
});

afterAll(async () => {
  await ctx.close();
});

describe('auth & token integration (PGlite)', () => {
  it('signs up, logs in, rejects wrong password, and validates session token', async () => {
    const signup = await signupUser(ctx.db, {
      email: 'testuser@example.com',
      password: 'StrongPassword!123',
      name: 'Test User',
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      delivery_address: '100 MG Road, Bengaluru',
      default_budget_inr: 450,
    });

    expect(signup.user.email).toBe('testuser@example.com');
    const fromSession = await getUserBySessionToken(ctx.db, signup.session.token);
    expect(fromSession?.id).toBe(signup.user.id);

    await expect(
      loginUser(ctx.db, { email: 'testuser@example.com', password: 'WrongPassword' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', httpStatus: 401 });

    const loginOk = await loginUser(ctx.db, {
      email: 'testuser@example.com',
      password: 'StrongPassword!123',
    });
    expect(loginOk.user.id).toBe(signup.user.id);
  });

  it('mints and revokes personal MCP bearer tokens', async () => {
    const demo = await loginUser(ctx.db, {
      email: 'priya@twiggy.demo',
      password: 'TwiggyDemo!2026',
    });
    const pat = await createPersonalApiToken(ctx.db, demo.user.id, 'Claude Desktop', 7);
    expect(pat.token.startsWith('twg_pat_')).toBe(true);

    const active = await getUserByApiToken(ctx.db, pat.token);
    expect(active?.user.id).toBe(demo.user.id);

    await revokeApiToken(ctx.db, demo.user.id, pat.id);
    const revoked = await getUserByApiToken(ctx.db, pat.token);
    expect(revoked).toBeNull();
  });

  it('creates isolated eval users with alias normalization across all 4 diets', async () => {
    const parsed = EvalTokenRequestSchema.parse({
      diet: 'non-veg',
      allergens: ['peanuts'],
      city: 'Bangalore',
      budget: '700',
    });
    const created = await createEvalToken(ctx.db, parsed);
    expect(created.token.startsWith('twg_eval_')).toBe(true);
    expect(created.profile.city).toBe('Bengaluru');
    expect(created.profile.diet).toBe('nonveg');
    expect(created.profile.allergens).toEqual(['peanut']);
    expect(created.profile.default_budget_inr).toBe(700);
    expect(created.profile.is_eval).toBe(true);

    const resolved = await getUserByApiToken(ctx.db, created.token);
    expect(resolved?.user.id).toBe(created.user_id);

    for (const diet of ['veg', 'jain', 'eggetarian', 'nonveg'] as const) {
      const e = await createEvalToken(ctx.db, {
        diet,
        allergens: [],
        city: 'Pune',
        budget: 500,
      });
      expect(e.profile.diet).toBe(diet);
    }
  });
});
