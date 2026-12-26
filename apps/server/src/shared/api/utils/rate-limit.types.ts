/** Each limited surface counts in its own bucket, so windows never share a key. */
export type RateLimitBucket =
  | InvitationRateLimitBucket
  | SignedInInvitationRateLimitBucket
  | 'invitation-flood'
  | 'public-church-profile'
  | 'public-church-events'
  | 'public-church-page'
  | 'error-report'
  | 'volunteer-transfer-confirm'
  | 'payment-webhook'
  | 'account-deletion'
  | 'account-photo-upload';

/** The configured window: at most `maxRequests` attempts per `windowMs`. */
export interface RateLimitPolicy {
  windowMs: number;
  maxRequests: number;
}

export interface RateLimitInput {
  bucket: RateLimitBucket;
  /** The client within the bucket, such as its IP. */
  key: string;
  limit: RateLimitPolicy;
  now?: number;
}

export interface RateLimitHitInput extends RateLimitPolicy {
  key: string;
  now: number;
}

/** One key's attempt times, oldest first, and the window they count in. */
export interface RateLimitWindow {
  windowMs: number;
  attempts: number[];
}

export interface RateLimitStore {
  /** Records an attempt for `key`; true once it exceeds `maxRequests` within the window. */
  hit(input: RateLimitHitInput): boolean;
  /** How many keys the store holds. */
  readonly size: number;
}

/** A public invitation action, each with its own budget per invitation. */
export type InvitationRateLimitBucket =
  | 'invitation-preview'
  | 'invitation-code'
  | 'invitation-redeem'
  | 'invitation-decline';

/** A signed-in invitation action, each with its own budget per account. */
export type SignedInInvitationRateLimitBucket =
  | 'invitation-church-accept'
  | 'invitation-ministry-accept'
  | 'invitation-ministry-decline';

export interface InvitationRateLimitInput {
  bucket: InvitationRateLimitBucket;
  invitationId: string;
  /** The client IP, counted only against the loose flood guard. */
  ip: string;
  limit: { perPerson: RateLimitPolicy; perIp: RateLimitPolicy };
}
