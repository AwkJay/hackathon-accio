// REQ:BONUS.CONTEXT
export type MealSlot =
  | 'breakfast'
  | 'lunch'
  | 'evening_snacks'
  | 'dinner'
  | 'late_night';

export type WeatherCondition = 'rainy' | 'hot' | 'cool' | 'mild';

export interface ContextRecommendation {
  mealSlot: MealSlot;
  mealLabel: string;
  istHour: number;
  condition: WeatherCondition;
  tempC: number;
  boostedCuisines: string[];
  preferLateNight: boolean;
  bannerText: string;
}

export function getIstHour(now: Date): number {
  const ist = new Date(
    now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
  );
  return ist.getHours();
}

export function getMealSlot(istHour: number): { slot: MealSlot; label: string } {
  if (istHour >= 6 && istHour < 11) return { slot: 'breakfast', label: 'Breakfast' };
  if (istHour >= 11 && istHour < 16) return { slot: 'lunch', label: 'Lunch' };
  if (istHour >= 16 && istHour < 19) return { slot: 'evening_snacks', label: 'Evening Snacks' };
  if (istHour >= 19 && istHour < 23) return { slot: 'dinner', label: 'Dinner' };
  return { slot: 'late_night', label: 'Late Night' };
}

export function classifyWeather(tempC: number, precipitationMm: number, weatherCode: number): WeatherCondition {
  if (precipitationMm > 0 || (weatherCode >= 51 && weatherCode <= 99)) return 'rainy';
  if (tempC >= 32) return 'hot';
  if (tempC <= 20) return 'cool';
  return 'mild';
}

export function buildContextRecommendation(input: {
  city: string;
  now: Date;
  tempC: number;
  condition: WeatherCondition;
}): ContextRecommendation {
  const istHour = getIstHour(input.now);
  const { slot, label } = getMealSlot(istHour);
  const preferLateNight = slot === 'late_night';

  const cuisines = new Set<string>();
  if (slot === 'breakfast') ['South Indian', 'Healthy'].forEach((c) => cuisines.add(c));
  if (slot === 'lunch') ['North Indian', 'South Indian', 'Biryani', 'Healthy'].forEach((c) => cuisines.add(c));
  if (slot === 'evening_snacks') ['Street Food', 'Desserts'].forEach((c) => cuisines.add(c));
  if (slot === 'dinner') ['North Indian', 'Biryani', 'Chinese', 'Seafood'].forEach((c) => cuisines.add(c));
  if (slot === 'late_night') ['Biryani', 'Chinese', 'Street Food'].forEach((c) => cuisines.add(c));

  if (input.condition === 'rainy') ['Street Food', 'Biryani'].forEach((c) => cuisines.add(c));
  if (input.condition === 'hot') ['Healthy', 'Desserts'].forEach((c) => cuisines.add(c));
  if (input.condition === 'cool') ['North Indian', 'Biryani'].forEach((c) => cuisines.add(c));

  const condLabel = input.condition[0]!.toUpperCase() + input.condition.slice(1);
  return {
    mealSlot: slot,
    mealLabel: label,
    istHour,
    condition: input.condition,
    tempC: Math.round(input.tempC),
    boostedCuisines: Array.from(cuisines),
    preferLateNight,
    bannerText: `${condLabel} · ${Math.round(input.tempC)}°C · ${input.city} · ${label}`,
  };
}
