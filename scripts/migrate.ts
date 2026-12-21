import { createDbContext, isRemotePostgresUrl } from '@/db/client';

async function main() {
  const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  const enableRls = isRemotePostgresUrl(url);
  console.log(
    `[migrate] target=${enableRls ? 'postgres (RLS enabled)' : 'pglite (local)'}`,
  );
  const ctx = await createDbContext({
    databaseUrl: url,
    autoMigrate: true,
    enableRls,
  });
  await ctx.close();
  console.log('[migrate] done.');
}

main().catch((err) => {
  console.error('[migrate] failed:', err);
  process.exit(1);
});
