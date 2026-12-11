import { ClientProfile, OperatorProfile } from "@/lib/types";

type PartialLocation = {
  lat?: number | null;
  lng?: number | null;
  city?: string | null;
  province?: string | null;
  serviceAreas?: Array<{ city?: string | null; province?: string | null; provinceCode?: string | null }> | null;
};

const EARTH_RADIUS_KM = 6371;
const DEFAULT_SERVICE_RADIUS_KM = 10;

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizeAddress(value: string | null | undefined): string {
  return (value || "").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.,]/g, "");
}

export function getDistanceKm(
  a: PartialLocation | null | undefined,
  b: PartialLocation | null | undefined
): number | null {
  if (!a || !b) return null;
  const lat1 = toFiniteNumber(a.lat);
  const lng1 = toFiniteNumber(a.lng);
  const lat2 = toFiniteNumber(b.lat);
  const lng2 = toFiniteNumber(b.lng);

  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  if (Math.abs(lat1) > 90 || Math.abs(lat2) > 90 || Math.abs(lng1) > 180 || Math.abs(lng2) > 180) return null;

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const radLat1 = toRad(lat1);
  const radLat2 = toRad(lat2);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(radLat1) * Math.cos(radLat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function isOperatorPublic(operator: OperatorProfile): boolean {
  return operator.idVerified === true && (operator.isAvailable ?? true);
}

export function isClientWithinOperatorRadius(client: ClientProfile, operator: OperatorProfile): boolean {
  if (!client) return false;
  const cityCovered = operator.serviceAreas?.some(area => {
    const sameCity = normalizeAddress(client.city) === normalizeAddress(area.city);
    const clientProvince = normalizeAddress(client.province);
    const sameProvince = clientProvince === normalizeAddress(area.province) || clientProvince === normalizeAddress(area.provinceCode);
    return sameCity && sameProvince;
  });
  if (operator.serviceAreaMode === "cities") return Boolean(cityCovered);
  if (operator.serviceAreaMode !== "radius" && cityCovered) return true;
  const radius = toFiniteNumber(operator.serviceRadius) ?? DEFAULT_SERVICE_RADIUS_KM;
  if (radius <= 0) return false;

  const distance = getDistanceKm(client, operator);
  if (distance == null) {
    const sameAddress = normalizeAddress(client.address) === normalizeAddress(operator.address);
    const sameCity = normalizeAddress(client.city) === normalizeAddress(operator.city);
    const sameProvince = normalizeAddress(client.province) === normalizeAddress(operator.province);
    return Boolean(client.address && operator.address && sameAddress && sameCity && sameProvince);
  }

  return distance <= radius;
}

/** Public profiles carry `acceptsCard` instead of the private Stripe account fields. */
export function canAcceptPlatformPayments(operator: Pick<OperatorProfile, "stripeConnectAccountId" | "stripeAccountStatus" | "acceptsCard">): boolean {
  return operator.acceptsCard === true || Boolean(operator.stripeConnectAccountId && operator.stripeAccountStatus === "connected");
}
