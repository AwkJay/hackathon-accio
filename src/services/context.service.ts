import {
  buildContextRecommendation,
  classifyWeather,
  type WeatherCondition,
} from '@/core/context/suggestions';
import { getCityCentroid } from '@/core/eta/eta';
import { normalizeCity } from '@/core/policy/normalize';

// REQ:BONUS.CONTEXT
interface CachedWeather {
  fetchedAtMs: number;
  tempC: number;
  condition: WeatherCondition;
  source: 'open-meteo' | 'fallback';
}

const WEATHER_TTL_MS = 15 * 60_000;
const weatherCache = new Map<string, CachedWeather>();

async function fetchWeatherForCity(city: string): Promise<CachedWeather> {
  const cached = weatherCache.get(city);
  if (cached) {
    const ttl = cached.source === 'fallback' ? 60_000 : WEATHER_TTL_MS;
    if (Date.now() - cached.fetchedAtMs < ttl) {
      return cached;
    }
  }

  const coords = getCityCentroid(city);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,precipitation,weather_code`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        weather_code?: number;
      };
    };
    const tempC = data.current?.temperature_2m ?? 27;
    const precip = data.current?.precipitation ?? 0;
    const code = data.current?.weather_code ?? 0;
    const entry: CachedWeather = {
      fetchedAtMs: Date.now(),
      tempC,
      condition: classifyWeather(tempC, precip, code),
      source: 'open-meteo',
    };
    weatherCache.set(city, entry);
    return entry;
  } catch {
    const fallback: CachedWeather = {
      fetchedAtMs: Date.now(),
      tempC: 27,
      condition: 'mild',
      source: 'fallback',
    };
    weatherCache.set(city, fallback);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

export async function getCityContext(cityInput: string, now = new Date()) {
  const city = normalizeCity(cityInput) ?? 'Bengaluru';
  const weather = await fetchWeatherForCity(city);
  const rec = buildContextRecommendation({
    city,
    now,
    tempC: weather.tempC,
    condition: weather.condition,
  });
  return {
    city,
    source: weather.source,
    summary: rec.bannerText,
    ...rec,
  };
}
