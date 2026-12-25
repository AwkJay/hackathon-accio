import { and, desc, eq, gt, inArray, isNull, lt } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { apiTokens, orders, sessions, users } from '@/db/schema';
import { DomainError } from '@/core/errors';
import { getCityCentroid } from '@/core/eta/eta';
import type { Diet } from '@/core/policy/normalize';
import {
  generateId,
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from '@/lib/crypto';

// REQ:M1
// REQ:M3
const SESSION_TTL_MS = 7 * 86_400_000;
const EVAL_TOKEN_TTL_MS = 24 * 3_600_000;
const EVAL_CLEANUP_AGE_MS = 48 * 3_600_000;

export interface SafeUserProfile {
  id: string;
  email: string | null;
  name: string;
  is_eval: boolean;
  diet: Diet;
  allergens: string[];
  city: string;
  delivery_address: string;
  lat: number;
  lng: number;
  default_budget_inr: number;
  created_at: string;
}

export function toSafeUser(row: typeof users.$inferSelect): SafeUserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    is_eval: row.isEval,
    diet: row.diet as Diet,
    allergens: row.allergens,
    city: row.city,
    delivery_address: row.deliveryAddress,
    lat: row.lat,
    lng: row.lng,
    default_budget_inr: row.defaultBudgetInr,
    created_at: row.createdAt.toISOString(),
  };
}

export async function createSession(db: AppDatabase, userId: string) {
  const token = generateOpaqueToken('sess');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({
    id: generateId('ses', 8),
    userId,
    tokenHash: token.hash,
    expiresAt,
  });
  return { token: token.raw, expiresAt };
}

export async function signupUser(
  db: AppDatabase,
  input: {
    email: string;
    password: string;
    name: string;
    diet: Diet;
    allergens: string[];
    city: string;
    delivery_address: string;
    default_budget_inr: number;
  },
) {
  const emailLower = input.email.trim().toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, emailLower));
  if (existing) {
    throw new DomainError({
      code: 'CONFLICT',
      httpStatus: 409,
      message: 'An account with this email already exists.',
    });
  }

  const centroid = getCityCentroid(input.city);
  const passwordHash = await hashPassword(input.password);
  const userId = generateId('usr', 8);

  const [created] = await db
    .insert(users)
    .values({
      id: userId,
      email: emailLower,
      passwordHash,
      name: input.name,
      isEval: false,
      diet: input.diet,
      allergens: input.allergens,
      city: input.city,
      deliveryAddress: input.delivery_address,
      lat: centroid.lat,
      lng: centroid.lng,
      defaultBudgetInr: input.default_budget_inr,
    })
    .returning();

  const session = await createSession(db, userId);
  return { user: toSafeUser(created!), session };
}

let cachedDummyHash: string | null = null;
async function getDummyPasswordHash(): Promise<string> {
  if (!cachedDummyHash) {
    cachedDummyHash = await hashPassword('twiggy-dummy-timing-guard-v1');
  }
  return cachedDummyHash;
}

export async function loginUser(
  db: AppDatabase,
  input: { email: string; password: string },
) {
  const emailLower = input.email.trim().toLowerCase();
  const [row] = await db.select().from(users).where(eq(users.email, emailLower));
  const targetHash = row?.passwordHash ?? (await getDummyPasswordHash());
  const valid = await verifyPassword(input.password, targetHash);
  if (!row || !valid) {
    throw new DomainError({
      code: 'UNAUTHORIZED',
      httpStatus: 401,
      message: 'Invalid email or password.',
    });
  }
  const session = await createSession(db, row.id);
  return { user: toSafeUser(row), session };
}

export async function logoutSession(db: AppDatabase, rawToken: string) {
  const hash = hashOpaqueToken(rawToken);
  await db.delete(sessions).where(eq(sessions.tokenHash, hash));
}

export async function getUserBySessionToken(
  db: AppDatabase,
  rawToken: string,
  now = new Date(),
): Promise<SafeUserProfile | null> {
  if (!rawToken) return null;
  const hash = hashOpaqueToken(rawToken);
  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hash), gt(sessions.expiresAt, now)))
    .limit(1);

  return rows[0] ? toSafeUser(rows[0].user) : null;
}

export async function getUserByApiToken(
  db: AppDatabase,
  rawToken: string,
  now = new Date(),
): Promise<{ user: SafeUserProfile; tokenId: string; scopes: string[] } | null> {
  if (!rawToken || !rawToken.startsWith('twg_')) return null;
  const hash = hashOpaqueToken(rawToken);
  const rows = await db
    .select({ token: apiTokens, user: users })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(
      and(
        eq(apiTokens.tokenHash, hash),
        isNull(apiTokens.revokedAt),
        gt(apiTokens.expiresAt, now),
      ),
    )
    .limit(1);

  const hit = rows[0];
  if (!hit) return null;

  // Best-effort last_used_at update (never block auth path on write hiccup)
  await db
    .update(apiTokens)
    .set({ lastUsedAt: now })
    .where(eq(apiTokens.id, hit.token.id))
    .catch(() => {});

  return {
    user: toSafeUser(hit.user),
    tokenId: hit.token.id,
    scopes: hit.token.scopes,
  };
}

export async function updateUserProfile(
  db: AppDatabase,
  userId: string,
  patch: {
    name?: string;
    diet?: Diet;
    allergens?: string[];
    city?: string;
    delivery_address?: string;
    lat?: number;
    lng?: number;
    default_budget_inr?: number;
  },
) {
  const updates: Partial<typeof users.$inferInsert> = {};
  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.diet !== undefined) updates.diet = patch.diet;
  if (patch.allergens !== undefined) updates.allergens = patch.allergens;
  if (patch.city !== undefined) {
    updates.city = patch.city;
    if (patch.lat === undefined || patch.lng === undefined) {
      const centroid = getCityCentroid(patch.city);
      updates.lat = centroid.lat;
      updates.lng = centroid.lng;
    }
  }
  if (patch.delivery_address !== undefined) {
    updates.deliveryAddress = patch.delivery_address;
  }
  if (patch.lat !== undefined) updates.lat = patch.lat;
  if (patch.lng !== undefined) updates.lng = patch.lng;
  if (patch.default_budget_inr !== undefined) {
    updates.defaultBudgetInr = patch.default_budget_inr;
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, userId))
    .returning();

  if (!updated) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: 'User not found.',
    });
  }
  return toSafeUser(updated);
}

export async function createPersonalApiToken(
  db: AppDatabase,
  userId: string,
  label: string,
  expiresInDays = 30,
) {
  const generated = generateOpaqueToken('pat');
  const expiresAt = new Date(Date.now() + expiresInDays * 86_400_000);
  const [row] = await db
    .insert(apiTokens)
    .values({
      id: generateId('tok', 8),
      userId,
      label,
      tokenPrefix: generated.displayPrefix,
      tokenHash: generated.hash,
      scopes: ['mcp:tools'],
      expiresAt,
    })
    .returning();

  return {
    id: row!.id,
    label: row!.label,
    token_prefix: row!.tokenPrefix,
    token: generated.raw, // Returned ONCE at creation only
    expires_at: row!.expiresAt.toISOString(),
    created_at: row!.createdAt.toISOString(),
  };
}

export async function listUserApiTokens(db: AppDatabase, userId: string) {
  const rows = await db
    .select({
      id: apiTokens.id,
      label: apiTokens.label,
      token_prefix: apiTokens.tokenPrefix,
      scopes: apiTokens.scopes,
      expires_at: apiTokens.expiresAt,
      revoked_at: apiTokens.revokedAt,
      last_used_at: apiTokens.lastUsedAt,
      created_at: apiTokens.createdAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));

  return rows.map((r) => ({
    ...r,
    expires_at: r.expires_at.toISOString(),
    revoked_at: r.revoked_at?.toISOString() ?? null,
    last_used_at: r.last_used_at?.toISOString() ?? null,
    created_at: r.created_at.toISOString(),
  }));
}

export async function revokeApiToken(
  db: AppDatabase,
  userId: string,
  tokenId: string,
) {
  const [revoked] = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId)))
    .returning({ id: apiTokens.id, revoked_at: apiTokens.revokedAt });

  if (!revoked) {
    throw new DomainError({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: 'Token not found.',
    });
  }
  return { id: revoked.id, revoked_at: revoked.revoked_at?.toISOString() ?? null };
}

/**
 * REQUIRED CONTRACT: POST /api/eval/token
 * Creates an isolated fresh user + 24h MCP bearer token.
 * Opportunistically deletes expired eval users older than 48h to avoid DB bloat.
 */
export async function createEvalToken(
  db: AppDatabase,
  input: {
    diet: Diet;
    allergens: string[];
    city: string;
    budget: number;
  },
  now = new Date(),
) {
  const cleanupCutoff = new Date(now.getTime() - EVAL_CLEANUP_AGE_MS);
  // Delete expired eval users cleanly (orders first to avoid RESTRICT FK trigger order issues)
  const staleUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.isEval, true), lt(users.createdAt, cleanupCutoff)))
    .limit(25)
    .catch(() => []);
  if (staleUsers.length > 0) {
    const staleIds = staleUsers.map((u) => u.id);
    await db
      .delete(orders)
      .where(inArray(orders.userId, staleIds))
      .catch(() => {});
    await db
      .delete(users)
      .where(inArray(users.id, staleIds))
      .catch(() => {});
  }

  const userId = generateId('eval_usr', 8);
  const centroid = getCityCentroid(input.city);
  const [userRow] = await db
    .insert(users)
    .values({
      id: userId,
      email: null,
      passwordHash: null,
      name: `Eval User (${input.diet})`,
      isEval: true,
      diet: input.diet,
      allergens: input.allergens,
      city: input.city,
      deliveryAddress: `${input.city} Central (Eval Default)`,
      lat: centroid.lat,
      lng: centroid.lng,
      defaultBudgetInr: input.budget,
      createdAt: now,
    })
    .returning();

  const generated = generateOpaqueToken('eval');
  const expiresAt = new Date(now.getTime() + EVAL_TOKEN_TTL_MS);

  await db.insert(apiTokens).values({
    id: generateId('tok', 8),
    userId,
    label: 'Automated Eval Token',
    tokenPrefix: generated.displayPrefix,
    tokenHash: generated.hash,
    scopes: ['mcp:tools'],
    expiresAt,
    createdAt: now,
  });

  return {
    token: generated.raw,
    user_id: userId,
    expires_at: expiresAt.toISOString(),
    profile: toSafeUser(userRow!),
  };
}

/**
 * Isolated zero-signup browser guest trial (`isEval: true` for 48h auto-cleanup),
 * without minting an unused MCP bearer token row.
 */
export async function createGuestUser(
  db: AppDatabase,
  input: {
    diet: Diet;
    allergens: string[];
    city: string;
    budget: number;
  },
  now = new Date(),
) {
  const cleanupCutoff = new Date(now.getTime() - EVAL_CLEANUP_AGE_MS);
  const staleUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.isEval, true), lt(users.createdAt, cleanupCutoff)))
    .limit(25)
    .catch(() => []);
  if (staleUsers.length > 0) {
    const staleIds = staleUsers.map((u) => u.id);
    await db
      .delete(orders)
      .where(inArray(orders.userId, staleIds))
      .catch(() => {});
    await db
      .delete(users)
      .where(inArray(users.id, staleIds))
      .catch(() => {});
  }

  const userId = generateId('guest_usr', 8);
  const centroid = getCityCentroid(input.city);
  const [userRow] = await db
    .insert(users)
    .values({
      id: userId,
      email: null,
      passwordHash: null,
      name: 'Guest',
      isEval: true,
      diet: input.diet,
      allergens: input.allergens,
      city: input.city,
      deliveryAddress: `${input.city} Central (Guest Default)`,
      lat: centroid.lat,
      lng: centroid.lng,
      defaultBudgetInr: input.budget,
      createdAt: now,
    })
    .returning();

  const session = await createSession(db, userId);
  return {
    user: toSafeUser(userRow!),
    session,
  };
}
