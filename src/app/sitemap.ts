import type { MetadataRoute } from 'next';

const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.PUBLIC_BASE_URL ||
  'https://hackathon-accio.vercel.app';

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const routes = [
    { path: '/', priority: 1.0 },
    { path: '/restaurants', priority: 0.9 },
    { path: '/security', priority: 0.9 },
    { path: '/connect', priority: 0.9 },
    { path: '/evals', priority: 0.9 },
    { path: '/group', priority: 0.7 },
    { path: '/orders', priority: 0.7 },
    { path: '/login', priority: 0.5 },
    { path: '/signup', priority: 0.5 },
    { path: '/about', priority: 0.6 },
    { path: '/contact', priority: 0.6 },
    { path: '/privacy', priority: 0.5 },
  ];

  return routes.map((r) => ({
    url: `${BASE_URL}${r.path}`,
    lastModified,
    changeFrequency: 'weekly',
    priority: r.priority,
  }));
}
