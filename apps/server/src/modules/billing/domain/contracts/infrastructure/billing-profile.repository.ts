import type { Instant } from '@lunalabs/time';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';
import type { CourtesyPeriod } from '@/modules/billing/domain/services/courtesy/courtesy.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindBillingProfileInput {
  churchId: ChurchId;
  tx?: TransactionContext;
}

/** A saved Billing Profile and when it was saved. */
export interface SavedBillingProfile {
  profile: BillingProfile;
  savedAt: Instant;
}

/** The Billing Profile with what its alert waits for, read in one statement. */
export interface BillingProfileWithCourtesy {
  saved: SavedBillingProfile | null;
  timeZone: string;
  courtesyPeriods: CourtesyPeriod[];
}

export interface SaveBillingProfileInput {
  churchId: ChurchId;
  profile: BillingProfile;
  /** Who saved it, for the audit only: the profile holds no User. */
  actorId: UserId;
  correlationId: string;
  at: Instant;
  tx: TransactionContext;
}

/** Each Church's one Billing Profile. */
export interface BillingProfileRepository {
  find(input: FindBillingProfileInput): Promise<SavedBillingProfile | null>;
  /** The same, with the Church's time zone and Courtesy periods (spec #1554). */
  findWithCourtesy(
    input: FindBillingProfileInput,
  ): Promise<BillingProfileWithCourtesy>;
  /** Writes it whole, replacing the one there, and audits it without the document. */
  save(input: SaveBillingProfileInput): Promise<void>;
}
