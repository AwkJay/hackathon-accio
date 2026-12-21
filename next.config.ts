import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Keep PGlite WASM external so serverless bundles stay lean (ADR-007)
  serverExternalPackages: ['@electric-sql/pglite'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
