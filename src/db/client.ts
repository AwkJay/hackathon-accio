import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import {
  BOOTSTRAP_SQL_STATEMENTS,
  ENABLE_RLS_STATEMENTS,
} from '@/db/bootstrap-sql';
import { schema } from '@/db/schema';

// REQ:M1
// REQ:M2
export type AppDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DbContext {
  db: AppDatabase;
  dialect: 'postgres' | 'pglite';
  execRaw: (sqlText: string) => Promise<void>;
  close: () => Promise<void>;
}

const globalForDb = globalThis as typeof globalThis & {
  __twiggyDbContextPromise?: Promise<DbContext>;
};

export function isRemotePostgresUrl(url: string | undefined): url is string {
  return Boolean(url && (url.startsWith('postgres://') || url.startsWith('postgresql://')));
}

async function applySchema(execRaw: (sqlText: string) => Promise<void>, enableRls: boolean) {
  for (const stmt of BOOTSTRAP_SQL_STATEMENTS) {
    await execRaw(stmt);
  }
  if (enableRls) {
    for (const stmt of ENABLE_RLS_STATEMENTS) {
      await execRaw(stmt);
    }
  }
}

export async function createDbContext(options?: {
  databaseUrl?: string;
  pgliteDataDir?: string | null;
  autoMigrate?: boolean;
  enableRls?: boolean;
}): Promise<DbContext> {
  const url = options?.databaseUrl ?? process.env.DATABASE_URL;

  if (isRemotePostgresUrl(url)) {
    const { default: postgres } = await import('postgres');
    const { drizzle } = await import('drizzle-orm/postgres-js');
    // Transaction pooler (:6543) requires prepare: false (ADR-007)
    const client = postgres(url, {
      prepare: false,
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
    });
    const db = drizzle(client, { schema }) as unknown as AppDatabase;
    const execRaw = async (sqlText: string) => {
      await client.unsafe(sqlText);
    };
    if (options?.autoMigrate) {
      await applySchema(execRaw, options.enableRls ?? true);
    }
    return {
      db,
      dialect: 'postgres',
      execRaw,
      close: async () => {
        await client.end({ timeout: 5 });
      },
    };
  }

  // Dynamic import keeps PGlite WASM out of Vercel serverless bundles (ADR-007)
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');

  const dataDir =
    options?.pgliteDataDir === null
      ? undefined
      : options?.pgliteDataDir ||
        process.env.PGLITE_DATA_DIR ||
        path.resolve(process.cwd(), '.data/twiggy-pglite');

  if (dataDir && dataDir !== 'memory://') {
    mkdirSync(dataDir, { recursive: true });
  }

  const pglite =
    dataDir && dataDir !== 'memory://' ? new PGlite(dataDir) : new PGlite();
  await pglite.waitReady;

  const execRaw = async (sqlText: string) => {
    await pglite.exec(sqlText);
  };

  if (options?.autoMigrate ?? true) {
    await applySchema(execRaw, options?.enableRls ?? false);
  }

  const db = drizzle(pglite, { schema }) as unknown as AppDatabase;
  return {
    db,
    dialect: 'pglite',
    execRaw,
    close: async () => {
      await pglite.close();
    },
  };
}

export function getDbContext(): Promise<DbContext> {
  if (!globalForDb.__twiggyDbContextPromise) {
    globalForDb.__twiggyDbContextPromise = createDbContext({
      autoMigrate: !isRemotePostgresUrl(process.env.DATABASE_URL),
      enableRls: false,
    });
  }
  return globalForDb.__twiggyDbContextPromise;
}

export async function getDb(): Promise<AppDatabase> {
  const ctx = await getDbContext();
  return ctx.db;
}

/**
 * Allows integration tests to inject an isolated in-memory PGlite DB instance.
 */
export function setGlobalDbContextForTests(ctx: DbContext | null) {
  if (ctx === null) {
    delete globalForDb.__twiggyDbContextPromise;
  } else {
    globalForDb.__twiggyDbContextPromise = Promise.resolve(ctx);
  }
}
