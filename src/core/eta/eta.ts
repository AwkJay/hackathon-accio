// REQ:M2
export interface LatLng {
  lat: number;
  lng: number;
}

export const ETA_CONFIG = {
  roadFactor: 1.3,
  avgSpeedKmph: 20,
  minTravelMinutes: 5,
  freeDeliveryThresholdInr: 250,
  flatDeliveryFeeInr: 25,
} as const;

// Computed from twiggy_genie_v1/restaurants.json city centroids
export const CITY_CENTROIDS: Record<string, LatLng> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};

export function getCityCentroid(city: string): LatLng {
  return CITY_CENTROIDS[city] ?? CITY_CENTROIDS.Bengaluru!;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface EtaBreakdown {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  totalEtaMinutes: number;
}

export function estimateEta(
  prepMinutes: number,
  restaurantLoc: LatLng,
  userLoc: LatLng,
): EtaBreakdown {
  const straightKm = haversineKm(restaurantLoc, userLoc);
  const roadKm = Math.round(straightKm * ETA_CONFIG.roadFactor * 100) / 100;
  const travelMinutes = Math.max(
    ETA_CONFIG.minTravelMinutes,
    Math.ceil((roadKm / ETA_CONFIG.avgSpeedKmph) * 60),
  );
  return {
    distanceKm: roadKm,
    prepMinutes,
    travelMinutes,
    totalEtaMinutes: prepMinutes + travelMinutes,
  };
}

// Free delivery >= ₹250 keeps Intent 1 (D2114 ₹272) genuinely <= ₹300 total
export function calculateDeliveryFeeInr(subtotalInr: number): number {
  if (subtotalInr <= 0) return 0;
  return subtotalInr >= ETA_CONFIG.freeDeliveryThresholdInr
    ? 0
    : ETA_CONFIG.flatDeliveryFeeInr;
}
