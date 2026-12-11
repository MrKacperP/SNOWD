import type { OperatorProfile, ServiceType } from "@/lib/types";

/**
 * The part of a user that other people may see. `users/{uid}` is private to its owner and SNOWD
 * staff; `publicProfiles/{uid}` holds this whitelist and is written only by the server
 * (src/lib/publicProfileServer.ts), always derived from the private document.
 *
 * Never add contact details, street addresses, exact coordinates, payment ids or verification
 * documents here. Phone numbers reach job counterparts through /api/people/contact instead.
 */
export const PUBLIC_PROFILES = "publicProfiles";
export const PRESENCE = "presence";

/** Operator base coordinates are rounded to this many degrees (about 1 km) before publishing. */
export const PUBLIC_COORDINATE_STEP = 0.01;

export type PublicServiceArea = {
  placeId?: string;
  city: string;
  province: string;
  provinceCode?: string;
  country?: "Canada";
  lat?: number;
  lng?: number;
  bounds?: { north: number; south: number; east: number; west: number };
};

export type PublicProfile = {
  uid: string;
  role: "client" | "operator";
  displayName: string;
  avatar?: string;
  city?: string;
  province?: string;
  createdAt?: unknown;
  onboardingComplete?: boolean;
  rating: number;
  reviewCount: number;
  // Operators only
  businessName?: string;
  logoUrl?: string;
  tagline?: string;
  brandDescription?: string;
  bio?: string;
  portfolioPhotos?: string[];
  equipment?: string[];
  serviceTypes?: ServiceType[];
  pricing?: OperatorProfile["pricing"];
  serviceRadius?: number;
  serviceAreaMode?: "radius" | "cities";
  serviceAreas?: PublicServiceArea[];
  /** Approximate service base (rounded), for "serves you" and distance. */
  lat?: number;
  lng?: number;
  isStudent?: boolean;
  studentVerified?: boolean;
  isAvailable?: boolean;
  idVerified?: boolean;
  /** True when the operator's Stripe account can take card payments. */
  acceptsCard?: boolean;
  completedJobs?: number;
};

const text = (value: unknown, max = 200) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const httpsUrl = (value: unknown) => {
  const url = text(value, 2048);
  return /^https:\/\//.test(url) ? url : undefined;
};
const round = (value: unknown) => {
  const n = num(value);
  return n === undefined ? undefined : Math.round(n / PUBLIC_COORDINATE_STEP) * PUBLIC_COORDINATE_STEP;
};
const compact = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== "")) as T;

function publicPricing(value: unknown): OperatorProfile["pricing"] | undefined {
  if (!value || typeof value !== "object") return undefined;
  const p = value as Record<string, unknown>;
  const d = (p.driveway && typeof p.driveway === "object" ? p.driveway : {}) as Record<string, unknown>;
  return compact({
    driveway: { small: num(d.small) ?? 0, medium: num(d.medium) ?? 0, large: num(d.large) ?? 0 },
    walkway: num(p.walkway) ?? 0,
    sidewalk: num(p.sidewalk) ?? 0,
    backyardPatio: num(p.backyardPatio),
    porch: num(p.porch),
    hourlyRate: num(p.hourlyRate),
  }) as OperatorProfile["pricing"];
}

function publicAreas(value: unknown): PublicServiceArea[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.slice(0, 50).flatMap((area) => {
    if (!area || typeof area !== "object") return [];
    const a = area as Record<string, unknown>;
    const b = a.bounds && typeof a.bounds === "object" ? (a.bounds as Record<string, unknown>) : null;
    // City-level areas: a city's centre and bounds are public geography, not anyone's address.
    return [compact({
      placeId: text(a.placeId, 300) || undefined,
      city: text(a.city),
      province: text(a.province),
      provinceCode: text(a.provinceCode, 10) || undefined,
      country: a.country === "Canada" ? ("Canada" as const) : undefined,
      lat: num(a.lat),
      lng: num(a.lng),
      bounds: b && [b.north, b.south, b.east, b.west].every((v) => num(v) !== undefined)
        ? { north: b.north as number, south: b.south as number, east: b.east as number, west: b.west as number }
        : undefined,
    })];
  });
}

/**
 * Builds the public profile from a private user document. Returns null for accounts that have no
 * public face (staff, disabled or deleted accounts).
 */
export function derivePublicProfile(uid: string, data: Record<string, unknown> | null | undefined): PublicProfile | null {
  if (!data || data.disabled === true) return null;
  const role = data.role;
  if (role !== "client" && role !== "operator") return null;
  const base: PublicProfile = {
    uid,
    role,
    displayName: text(data.displayName, 120) || "SNOWD member",
    avatar: httpsUrl(data.avatar),
    city: text(data.city, 120) || undefined,
    province: text(data.province, 60) || undefined,
    createdAt: data.createdAt ?? undefined,
    onboardingComplete: typeof data.onboardingComplete === "boolean" ? data.onboardingComplete : undefined,
    rating: num(data.rating) ?? 0,
    reviewCount: num(data.reviewCount) ?? 0,
  };
  if (role === "client") return compact(base);
  return compact<PublicProfile>({
    ...base,
    businessName: text(data.businessName, 120) || undefined,
    logoUrl: httpsUrl(data.logoUrl),
    tagline: text(data.tagline, 200) || undefined,
    brandDescription: text(data.brandDescription, 2000) || undefined,
    bio: text(data.bio, 2000) || undefined,
    portfolioPhotos: Array.isArray(data.portfolioPhotos) ? data.portfolioPhotos.map(httpsUrl).filter((u): u is string => !!u).slice(0, 30) : undefined,
    equipment: Array.isArray(data.equipment) ? data.equipment.map((e) => text(e, 80)).filter(Boolean).slice(0, 30) : undefined,
    serviceTypes: Array.isArray(data.serviceTypes) ? (data.serviceTypes.filter((s) => typeof s === "string").slice(0, 20) as ServiceType[]) : undefined,
    pricing: publicPricing(data.pricing),
    serviceRadius: num(data.serviceRadius),
    serviceAreaMode: data.serviceAreaMode === "radius" ? "radius" : data.serviceAreaMode === "cities" ? "cities" : undefined,
    serviceAreas: publicAreas(data.serviceAreas),
    lat: round(data.lat),
    lng: round(data.lng),
    isStudent: typeof data.isStudent === "boolean" ? data.isStudent : undefined,
    studentVerified: typeof data.studentVerified === "boolean" ? data.studentVerified : undefined,
    isAvailable: typeof data.isAvailable === "boolean" ? data.isAvailable : undefined,
    idVerified: data.idVerified === true,
    acceptsCard: Boolean(data.stripeConnectAccountId && data.stripeAccountStatus === "connected"),
    // Server-counted (recomputeCompletedJobs); the legacy self-written totalJobsCompleted is ignored.
    completedJobs: num(data.completedJobs) ?? 0,
  });
}

/** A stable fingerprint of what the public profile would contain, to skip redundant syncs. */
export function publicProfileKey(profile: PublicProfile | null) {
  if (!profile) return "none";
  const { createdAt: _createdAt, ...rest } = profile;
  void _createdAt;
  return stableJson(rest);
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

/**
 * Lets the existing discovery and pricing helpers (which take OperatorProfile) work with a public
 * profile. canAcceptPlatformPayments reads `acceptsCard` in place of the private Stripe fields.
 */
export function operatorFromPublic(profile: PublicProfile): OperatorProfile {
  return { ...profile } as unknown as OperatorProfile;
}

/** Fields a person may never set on their own `users` document (server or staff only). */
export const SERVER_OWNED_PROFILE_FIELDS = ["rating", "reviewCount", "completedJobs", "totalJobsCompleted", "verified", "studentVerified"] as const;
