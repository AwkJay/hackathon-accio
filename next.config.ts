import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Keep PGlite WASM external so serverless bundles stay lean (ADR-007)
  serverExternalPackages: ['@electric-sql/pglite'],
  // Prevent 308 redirect on POST /mcp/ (strict HTTP MCP clients drop auth or reject POST redirects)
  skipTrailingSlashRedirect: true,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
    ];
  },
};

export default nextConfig;
