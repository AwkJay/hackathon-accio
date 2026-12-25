export const CUISINE_IMAGE_MAP: Record<string, string> = {
  'South Indian': '/images/cuisines/south-indian.webp',
  'North Indian': '/images/cuisines/north-indian.webp',
  Biryani: '/images/cuisines/biryani.webp',
  Chinese: '/images/cuisines/chinese.webp',
  'Street Food': '/images/cuisines/street-food.webp',
  Desserts: '/images/cuisines/desserts.webp',
  Seafood: '/images/cuisines/seafood.webp',
  Healthy: '/images/cuisines/healthy.webp',
};

export const CUISINE_LIST = Object.keys(CUISINE_IMAGE_MAP);

export function getCuisineImage(cuisine: string): string | null {
  return CUISINE_IMAGE_MAP[cuisine] ?? null;
}
