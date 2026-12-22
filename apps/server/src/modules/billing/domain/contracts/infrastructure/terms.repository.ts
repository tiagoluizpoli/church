import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindTermsInEffectInput {
  at: Instant;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface IsTermsAcceptedInput {
  churchId: ChurchId;
  version: string;
  tx?: TransactionContext;
}

export interface SaveTermsAcceptanceInput {
  churchId: ChurchId;
  version: string;
  actorId: UserId;
  /** The change's, shared with the audit rows of the changes it came with. */
  correlationId: string;
  at: Instant;
  tx: TransactionContext;
}

export interface SaveTermsVersionInput {
  version: string;
  announcedAt: Instant;
  effectiveFrom: Instant;
  tx: TransactionContext;
}

/** A Terms version announced ahead of the day it takes effect. */
export interface AnnouncedTermsVersion {
  version: string;
  effectiveFrom: Instant;
}

export interface ListTermsTakingEffectInput {
  /** The earliest and latest effective-from to read, inclusive. */
  from: Instant;
  to: Instant;
}

export interface MarkTermsNoticeSentInput {
  churchId: ChurchId;
  version: string;
  at: Instant;
  tx: TransactionContext;
}

/** The Terms versions, platform data, and each Church's acceptances. */
export interface TermsRepository {
  /** The latest version effective at or before `at`, or null with none. */
  findVersionInEffect(input: FindTermsInEffectInput): Promise<string | null>;
  isAccepted(input: IsTermsAcceptedInput): Promise<boolean>;
  /** Records the acceptance and audits it; one already there stays as it is. */
  saveAcceptance(input: SaveTermsAcceptanceInput): Promise<void>;
  /** Adds a version; false, writing nothing, when one has its name already. */
  saveVersion(input: SaveTermsVersionInput): Promise<boolean>;
  /** The next version to take effect after `at`, or null with none announced. */
  findAnnounced(
    input: FindTermsInEffectInput,
  ): Promise<AnnouncedTermsVersion | null>;
  /** The versions announced ahead that take effect in these instants, by effective-from. */
  listTakingEffect(
    input: ListTermsTakingEffectInput,
  ): Promise<AnnouncedTermsVersion[]>;
  /**
   * Records the effective-day notice to the Church's Owner unless it is
   * there: true for the one call that recorded it, false for every other.
   */
  markNoticeSent(input: MarkTermsNoticeSentInput): Promise<boolean>;
}
