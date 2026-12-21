import type { MetadataRoute } from 'next';

const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.PUBLIC_BASE_URL ||
  'https://hackathon-accio.vercel.app';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/restaurants', '/security', '/connect', '/evals', '/group', '/orders', '/login', '/signup', '/llms.txt', '/.well-known/mcp.json', '/api/mcp-tools'],
        disallow: ['/api/auth/', '/api/cart', '/api/orders', '/api/chat'],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
