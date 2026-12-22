// ============================================
// snowd.ca — Type Definitions
// ============================================

export type UserRole = "client" | "operator" | "admin" | "employee";

export type EmployeePermission = "users" | "chats" | "transactions" | "claims" | "analytics" | "calls";

export type PaymentMethod = "cash" | "credit" | "e-transfer";

export type JobStatus =
  | "pending"
  | "accepted"
  | "en-route"
  | "in-progress"
  | "completed"
  | "cancelled";

export type ServiceType =
  | "driveway"
  | "walkway"
  | "sidewalk"
  | "parking-lot"
  | "roof"
  | "backyard-patio"
  | "porch"
  | "other";

/** The only areas clients can book and operators can offer. Older orders may still carry retired types. */
export const SHOVELING_SERVICES = [
  ["driveway", "Driveway"],
  ["porch", "Walkway"],
  ["sidewalk", "Sidewalk"],
  ["backyard-patio", "Backyard patio"],
] as const satisfies readonly (readonly [ServiceType, string])[];

export const SERVICE_LABELS: Record<ServiceType, string> = {
  driveway: "Driveway",
  porch: "Walkway",
  sidewalk: "Sidewalk",
  "backyard-patio": "Backyard patio",
  walkway: "Walkway",
  "parking-lot": "Parking lot",
  roof: "Roof",
  other: "Other",
};

export const isShovelingService = (service: string): service is ServiceType =>
  SHOVELING_SERVICES.some(([value]) => value === service);

export type PropertySize = "small" | "medium" | "large" | "commercial";
export type DrivewayLayout = "side-by-side" | "end-to-end" | "mixed";
/** The kind of home, so the plan of what to clear matches it: its own lot, sharing a wall, or on a corner. */
export type HomeStyle = "detached" | "attached" | "corner";

export type PropertyUse = "home" | "rental" | "business" | "cottage" | "other";
export const PROPERTY_USES = [
  ["home", "Main home"],
  ["rental", "Rental property"],
  ["business", "Business"],
  ["cottage", "Cottage"],
  ["other", "Other"],
] as const satisfies readonly (readonly [PropertyUse, string])[];

export type ThemePreference = "light";

export type ClaimStatus = "open" | "under-review" | "resolved" | "dismissed";
export type ClaimType = "property-damage" | "incomplete-job" | "misconduct" | "other";

// -- Users --
export interface UserProfile {
  disabled?: boolean;
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  role: UserRole;
  avatar?: string;
  createdAt: Date;
  onboardingComplete: boolean;
  accountNumber?: number;
  // Canadian-specific
  province: string;
  city: string;
  postalCode: string;
  address: string;
  // Status & Preferences
  isOnline?: boolean;
  lastSeen?: Date;
  themePreference?: ThemePreference;
  emailNotifications?: {
    account?: boolean;
    workOrders?: boolean;
  };
  /** Chats this user has moved to Archived in Messages. */
  archivedChats?: string[];
  // Stripe
  stripeCustomerId?: string;
  stripePaymentMethods?: {
    id: string;
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
  }[];
  // Location coordinates
  lat?: number;
  lng?: number;
  // Payment preferences
  preferredPaymentMethod?: PaymentMethod;
  // ID Verification. New uploads store a private Storage path; idPhotoUrl is the legacy download URL.
  idPhotoPath?: string;
  idPhotoUrl?: string;
  idVerified?: boolean;
  // Account approval (operators only — clients are auto-approved)
  accountApproved?: boolean;
  verificationStatus?: "not-submitted" | "pending" | "approved" | "rejected";
  verificationNote?: string; // Admin note on rejection
  verificationReasonCategory?: "document-quality" | "name-mismatch" | "expired-id" | "unsupported-document" | "other";
  approvedByAdmin?: string;
  reviewedByAdminUid?: string;
  rejectedAt?: Date;
  approvedAt?: Date;
  // Student verification
  studentVerified?: boolean;
  // Employee-specific
  employeePermissions?: EmployeePermission[];
  addedByAdmin?: string;
  // Stripe Connect (operators)
  stripeConnectAccountId?: string;
  stripeAccountStatus?: "connected" | "pending" | "disabled" | "failed";
  stripeEnabledJobsOnly?: boolean;
  /** Public profiles only: whether the operator can take card payments (derived on the server). */
  acceptsCard?: boolean;
}

export interface ClientProfile extends UserProfile {
  role: "client";
  age?: number;
  simplifiedMode?: boolean;
  propertyDetails: {
    propertySize: PropertySize;
    serviceTypes: ServiceType[];
    specialInstructions?: string;
    photos?: string[];
    use?: PropertyUse;
    areaSqft?: number;
    /** How the cars park: side by side (a wide drive), end to end (a long one), or two and one. */
    drivewayLayout?: DrivewayLayout;
    /** Detached, semi or town (attached), or on a corner lot with a sidewalk along two sides. */
    homeStyle?: HomeStyle;
  };
  savedOperators: string[]; // operator UIDs
  favoriteOperatorId?: string; // primary favorite operator UID
  jobHistory: string[]; // job IDs
}

export interface OperatorProfile extends UserProfile {
  role: "operator";
  businessName?: string;
  isStudent: boolean;
  studentTranscriptPath?: string;
  /** Legacy download URL; new uploads store studentTranscriptPath. */
  studentTranscriptUrl?: string;
  age?: number;
  bio: string;
  equipment: string[];
  serviceRadius: number; // km
  serviceAreaMode?: "radius" | "cities";
  serviceAreas?: OperatorServiceArea[];
  serviceTypes: ServiceType[];
  pricing: {
    driveway: { small: number; medium: number; large: number };
    walkway: number;
    sidewalk: number;
    backyardPatio?: number;
    porch?: number;
    hourlyRate?: number;
  };
  rating: number;
  reviewCount: number;
  verified: boolean;
  isAvailable?: boolean;
  totalJobsCompleted?: number;
  availability: {
    [key: string]: { start: string; end: string }; // day -> times
  };
  activeJobs: string[];
  completedJobs: number;
  portfolioPhotos?: string[]; // photo URLs of past work
  logoUrl?: string;
  tagline?: string;
  brandDescription?: string;
}

export interface OperatorServiceArea {
  placeId: string;
  city: string;
  province: string;
  provinceCode: string;
  country: "Canada";
  lat: number;
  lng: number;
  bounds?: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
}

export interface ScheduleProposal {
  id: string;
  proposedBy: string;
  recipientId: string;
  scheduleMode: "asap" | "scheduled";
  scheduledDate: Date | null;
  scheduledTime: string;
  scheduleTimezone: string;
}

// -- Jobs --
export interface Job {
  id: string;
  orderNumber?: string;
  previousOrderId?: string;
  bookingInitiator?: string;
  /** Set when the order came from a homeowner's open job post that this operator accepted. */
  jobPostId?: string;
  awaitingResponseFrom?: string | null;
  scheduleProposal?: ScheduleProposal | null;
  scheduleMode?: "asap" | "scheduled";
  scheduleTimezone?: string;
  revision?: number;
  declinedBy?: string;
  legacyChatId?: string;
  clientId: string;
  operatorId: string;
  status: JobStatus;
  serviceTypes: ServiceType[];
  propertySize: PropertySize;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  clientLat?: number | null;
  clientLng?: number | null;
  specialInstructions?: string;
  scheduledDate: Date | null;
  scheduledTime: string;
  estimatedDuration: number; // minutes
  price: number; // Client total in CAD
  operatorAmount?: number; // Agreed payout in cents
  platformFeeAmount?: number;
  pricingVersion?: number;
  paymentMethod: PaymentMethod;
  paymentStatus: "pending" | "held" | "paid" | "refunded";
  stripePaymentIntentId?: string;
  stripePaymentAccountId?: string | null;
  requiresCardPayment?: boolean;
  cashPaymentAcknowledged?: boolean;
  cashPaymentDeferredAt?: Date;
  cashRefundedAt?: Date;
  cashRefundedBy?: string;
  cashConfirmedBy?: string;
  cashConfirmedAt?: Date;
  paymentCapturedAt?: Date;
  paymentCaptureAttempts?: number;
  completionPhotoUrl?: string;
  eta?: number; // minutes
  /** Minutes away, set when the operator confirmed an ASAP visit from within 1 km. */
  nearbyEta?: number;
  nearbyEtaAt?: unknown;
  etaSource?: "route" | "estimate";
  estimatedArrivalAt?: Date;
  operatorLat?: number | null;
  operatorLng?: number | null;
  operatorApproxLat?: number | null;
  operatorApproxLng?: number | null;
  operatorLocationRadiusKm?: number | null;
  operatorLocationAccuracy?: number | null;
  operatorLocationUpdatedAt?: Date | null;
  startTime?: Date;
  completionTime?: Date;
  clientRating?: number;
  clientReview?: string;
  operatorNotes?: string;
  chatId: string;
  createdAt: Date;
  updatedAt: Date;
  cancelledAt?: Date;
  cancelledBy?: string;
  /** Set on cancellations that should show on both dashboards until the other party has seen them. */
  cancellationNotice?: boolean;
  cancellationSeenAt?: Date | null;
}

// -- Messaging --
export type MessageType = "text" | "system" | "payment" | "eta-update" | "status-update" | "image" | "voice" | "payment-request" | "completion-photo" | "progress-update" | "file";

export interface ChatMessage {
  pending?: boolean; // Local Firestore write awaiting server confirmation
  id: string;
  chatId: string;
  jobId?: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  content: string;
  metadata?: {
    amount?: number;
    paymentMethod?: PaymentMethod;
    newStatus?: JobStatus;
    eta?: number;
    imageUrl?: string;
    audioUrl?: string;
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
    fileType?: string;
    durationMs?: number;
    peaks?: number[];
    paymentIntentId?: string;
    completionPhotoUrl?: string;
    progressStep?: string;
  };
  replyTo?: { id: string; senderName: string; content: string };
  reactions?: Record<string, string>; // uid -> emoji
  read: boolean;
  createdAt: Date;
}

// One chat per pair of participants (`pair-{uidA}_{uidB}`); work orders live inside it.
export interface Chat {
  id: string;
  legacyHistory?: boolean;
  legacyJobIds?: string[];
  jobId: string; // Most recent work order
  jobIds?: string[]; // Every work order in this chat
  openJobIds?: string[]; // Work orders not yet completed or cancelled
  mergedInto?: string; // Retired per-order chat → pair chat id
  mergedFrom?: string[];
  participants: string[];
  lastMessage?: string;
  lastMessageTime?: Date;
  lastActivityTime?: Date;
  unreadCount: { [uid: string]: number };
  createdAt: Date;
}

// -- Reviews --
export interface Review {
  id: string;
  jobId: string;
  clientId: string;
  operatorId: string;
  rating: number;
  comment: string;
  createdAt: Date;
}

// -- Transactions --
export interface Transaction {
  id: string;
  jobId: string;
  chatId?: string;
  clientId: string;
  operatorId: string;
  amount: number;
  operatorAmount?: number;
  tipAmount?: number;
  cashReceived?: number;
  paymentMethod?: PaymentMethod;
  status: "held" | "paid" | "refunded" | "cancelled";
  stripePaymentIntentId?: string;
  stripePaymentAccountId?: string | null;
  description: string;
  serviceTypes: ServiceType[];
  address: string;
  createdAt: Date;
  completedAt?: Date;
  clientName?: string;
  operatorName?: string;
}

// -- Admin --
export interface AdminProfile extends UserProfile {
  role: "admin";
}

// -- Claims --
export interface Claim {
  id: string;
  jobId: string;
  chatId?: string;
  claimantId: string;
  claimantRole: "client" | "operator";
  againstId: string;
  type: ClaimType;
  status: ClaimStatus;
  title: string;
  description: string;
  photoUrls?: string[];
  adminNotes?: string;
  resolution?: string;
  createdAt: Date;
  updatedAt: Date;
}

// -- Support Tickets --
export interface SupportTicket {
  id: string;
  userId: string;
  userRole: UserRole;
  subject: string;
  description: string;
  status: "open" | "in-progress" | "resolved" | "closed";
  adminResponse?: string;
  createdAt: Date;
  updatedAt: Date;
}

// -- Chat Extensions --
export interface ChatArchive {
  chatId: string;
  archivedBy: string;
  archivedAt: Date;
}

// -- Onboarding --
export interface OnboardingData {
  step: number;
  role?: UserRole;
  displayName?: string;
  phone?: string;
  province?: string;
  city?: string;
  postalCode?: string;
  address?: string;
  // Client-specific
  propertySize?: PropertySize;
  serviceTypes?: ServiceType[];
  specialInstructions?: string;
  // Operator-specific
  businessName?: string;
  isStudent?: boolean;
  age?: number;
  bio?: string;
  equipment?: string[];
  serviceRadius?: number;
  pricing?: OperatorProfile["pricing"];
}

// -- Canadian Provinces --
export const CANADIAN_PROVINCES = [
  { code: "AB", name: "Alberta" },
  { code: "BC", name: "British Columbia" },
  { code: "MB", name: "Manitoba" },
  { code: "NB", name: "New Brunswick" },
  { code: "NL", name: "Newfoundland and Labrador" },
  { code: "NS", name: "Nova Scotia" },
  { code: "NT", name: "Northwest Territories" },
  { code: "NU", name: "Nunavut" },
  { code: "ON", name: "Ontario" },
  { code: "PE", name: "Prince Edward Island" },
  { code: "QC", name: "Quebec" },
  { code: "SK", name: "Saskatchewan" },
  { code: "YT", name: "Yukon" },
] as const;

export const EQUIPMENT_OPTIONS = [
  "Snow Shovel",
  "Snow Blower",
  "Ice Scraper",
  "Salt/Sand Spreader",
  "Plow Truck",
  "Bobcat/Loader",
  "Roof Rake",
  "Wheelbarrow",
  "Ice Melt/Salt",
] as const;
