import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { DomainError } from '@/core/errors';
import { getDb } from '@/db/client';
import {
  getUserByApiToken,
  getUserBySessionToken,
  type SafeUserProfile,
} from '@/services/auth.service';

// REQ:M1
// REQ:M3
export const SESSION_COOKIE_NAME = 'twiggy_session';

export interface AuthContext {
  user: SafeUserProfile;
  via: 'cookie' | 'bearer';
  tokenId?: string;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export async function getSessionCookieToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export function setSessionCookie(res: NextResponse, rawToken: string, expiresAt: Date) {
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export async function getOptionalAuth(req: Request): Promise<AuthContext | null> {
  const db = await getDb();
  const bearer = extractBearerToken(req);
  if (bearer) {
    const resolved = await getUserByApiToken(db, bearer);
    if (resolved) {
      return { user: resolved.user, via: 'bearer', tokenId: resolved.tokenId };
    }
    return null;
  }

  const cookieToken = await getSessionCookieToken();
  if (cookieToken) {
    const user = await getUserBySessionToken(db, cookieToken);
    if (user) {
      return { user, via: 'cookie' };
    }
  }
  return null;
}

export async function requireAuth(req: Request): Promise<AuthContext> {
  const auth = await getOptionalAuth(req);
  if (!auth) {
    throw new DomainError({
      code: 'UNAUTHORIZED',
      httpStatus: 401,
      message: 'Authentication required. Sign in or pass Authorization: Bearer <token>.',
    });
  }
  return auth;
}

// Strict cookie-only guard (PATCH /api/auth/profile, token minting/revoking)
export async function requireCookieAuth(): Promise<AuthContext> {
  const db = await getDb();
  const cookieToken = await getSessionCookieToken();
  if (!cookieToken) {
    throw new DomainError({
      code: 'UNAUTHORIZED',
      httpStatus: 401,
      message: 'Browser session cookie required. Bearer/eval tokens cannot perform this action.',
    });
  }
  const user = await getUserBySessionToken(db, cookieToken);
  if (!user) {
    throw new DomainError({
      code: 'UNAUTHORIZED',
      httpStatus: 401,
      message: 'Session expired or invalid. Please sign in again.',
    });
  }
  return { user, via: 'cookie' };
}
