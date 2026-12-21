import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

// REQ:M1
// REQ:M3
const scrypt = promisify(scryptCallback);

const DEV_FALLBACK_PEPPER = 'twiggy-dev-only-pepper-change-in-prod-2026';

export function getTokenPepper(): string {
  const pepper = process.env.TOKEN_PEPPER || process.env.AUTH_SECRET;
  if (pepper && pepper.length >= 16) return pepper;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('TOKEN_PEPPER (or AUTH_SECRET >= 16 chars) is required in production.');
  }
  return DEV_FALLBACK_PEPPER;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (!storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = (await scrypt(password, salt, keyBuf.length)) as Buffer;
  if (derived.length !== keyBuf.length) return false;
  return timingSafeEqual(derived, keyBuf);
}

export function hashOpaqueToken(token: string): string {
  return createHmac('sha256', getTokenPepper()).update(token).digest('hex');
}

export function generateOpaqueToken(prefix: 'sess' | 'pat' | 'eval'): {
  raw: string;
  hash: string;
  displayPrefix: string;
} {
  const secret = randomBytes(32).toString('base64url');
  const raw = `twg_${prefix}_${secret}`;
  return {
    raw,
    hash: hashOpaqueToken(raw),
    displayPrefix: raw.slice(0, 16),
  };
}

export function generateId(prefix: string, bytes = 8): string {
  return `${prefix}_${randomBytes(bytes).toString('hex')}`;
}

export function generateShortCode(length = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[buf[i]! % alphabet.length];
  }
  return out;
}
