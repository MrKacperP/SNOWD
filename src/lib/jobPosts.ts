import type { OperatorProfile, PaymentMethod, PropertySize, ServiceType } from "@/lib/types";
import { canAcceptPlatformPayments, getDistanceKm, isClientWithinOperatorRadius, isOperatorPublic } from "@/lib/operatorDiscovery";
import type { ClientProfile } from "@/lib/types";

/**
 * A homeowner's open job: they set the work, the time and their price, and every nearby operator
 * who can do it is notified. The first operator to accept turns it into an ordinary work order.
 */
export type JobPostStatus = "open" | "claimed" | "cancelled" | "expired";

export interface JobPost {
  id: string;
  clientId: string;
  status: JobPostStatus;
  serviceTypes: ServiceType[];
  propertySize: PropertySize;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  lat: number | null;
  lng: number | null;
  specialInstructions: string;
  scheduleMode: "asap" | "scheduled";
  scheduledDate: unknown;
  scheduledTime: string;
  scheduleTimezone: string;
  /** What the operator earns, in CAD. */
  offer: number;
  /** What the homeowner pays, in CAD (adds the card fee when paying by card). */
  price: number;
  operatorAmount: number;
  platformFeeAmount: number;
  pricingVersion: number;
  pricingPolicy?: unknown;
  paymentMethod: PaymentMethod;
  notifiedCount: number;
  operatorId?: string;
  jobId?: string;
  createdAt: unknown;
  expiresAt: unknown;
  claimedAt?: unknown;
  cancelledAt?: unknown;
}

/** What an operator sees on the job board before accepting: no street address, no customer identity. */
export interface BoardPost {
  id: string;
  serviceTypes: ServiceType[];
  propertySize: PropertySize;
  city: string;
  province: string;
  distanceKm: number | null;
  specialInstructions: string;
  scheduleMode: "asap" | "scheduled";
  scheduledAt: number | null;
  scheduledTime: string;
  /** What the operator earns, in CAD. */
  offer: number;
  paymentMethod: PaymentMethod;
  postedAt: number;
  expiresAt: number;
}

export const OFFER_MIN = 10;
export const OFFER_MAX = 1000;
/** In range and in whole cents. Allows for float error: 10.2 * 100 is 1019.9999999999999. */
export const isValidOffer = (offer: number) =>
  Number.isFinite(offer) && offer >= OFFER_MIN && offer <= OFFER_MAX && Math.abs(Math.round(offer * 100) - offer * 100) < 1e-6;
/** An ASAP post that nobody takes stops showing after this long. */
export const ASAP_POST_HOURS = 12;

const millis = (value: unknown) => {
  if (!value) return 0;
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.getTime();
  const v = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  if (typeof v._seconds === "number") return v._seconds * 1000;
  return 0;
};
export const postMillis = millis;

/** Open and not past its time. */
export function isPostLive(post: Pick<JobPost, "status" | "expiresAt">, now = Date.now()) {
  return post.status === "open" && millis(post.expiresAt) > now;
}

/** The post's state as the homeowner sees it, counting an open post past its time as expired. */
export function postState(post: Pick<JobPost, "status" | "expiresAt">, now = Date.now()): JobPostStatus {
  return post.status === "open" && millis(post.expiresAt) <= now ? "expired" : post.status;
}

/** Areas an operator clears; an operator with none listed clears the four standard areas. */
export function operatorServices(operator: Pick<OperatorProfile, "serviceTypes">): string[] {
  return operator.serviceTypes?.length ? operator.serviceTypes : ["driveway", "porch", "sidewalk", "backyard-patio"];
}

/**
 * Why this operator can't take this post, or null when they can: they must be verified and
 * available, serve the address, clear every requested area, and take cards for a card post.
 */
export function postMismatch(post: Pick<JobPost, "lat" | "lng" | "address" | "city" | "province" | "postalCode" | "serviceTypes" | "paymentMethod">, operator: OperatorProfile): string | null {
  if (operator.role !== "operator" || !isOperatorPublic(operator)) return "Finish ID verification to take jobs from the board.";
  const place = { ...post, role: "client" } as unknown as ClientProfile;
  if (!isClientWithinOperatorRadius(place, operator)) return "This job is outside your service area.";
  const offered = operatorServices(operator);
  if (!post.serviceTypes.every((s) => offered.includes(s))) return "This job includes an area you don’t clear.";
  if (post.paymentMethod === "credit" && !canAcceptPlatformPayments(operator)) return "This customer pays by card. Set up card payments to take it.";
  return null;
}

export function toBoardPost(post: JobPost, operator: OperatorProfile): BoardPost {
  return {
    id: post.id,
    serviceTypes: post.serviceTypes,
    propertySize: post.propertySize,
    city: post.city,
    province: post.province,
    distanceKm: getDistanceKm(operator, post),
    specialInstructions: post.specialInstructions,
    scheduleMode: post.scheduleMode,
    scheduledAt: millis(post.scheduledDate) || null,
    scheduledTime: post.scheduledTime,
    offer: post.offer,
    paymentMethod: post.paymentMethod,
    postedAt: millis(post.createdAt),
    expiresAt: millis(post.expiresAt),
  };
}
