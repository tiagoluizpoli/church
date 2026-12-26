import type { CourtesyPeriod } from '../../services/courtesy/courtesy.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListBillingContactsInput {
  churchId: ChurchId;
  tx: TransactionContext;
}

export interface ListChurchesInput {
  /** Paid Modules: only a Church with any of them on is listed; every Church without. */
  modules?: readonly string[];
  /** A batch's size and the last Church of the batch before; all at once without. */
  limit?: number;
  after?: ChurchId;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface IsBillingContactEmailInput extends ListBillingContactsInput {
  email: string;
}

/** A Church a billing announcement may concern. */
export interface AnnouncedChurch {
  churchId: ChurchId;
  timeZone: string;
  /** Its Courtesy periods, by start (spec #1554). */
  courtesyPeriods: CourtesyPeriod[];
}

/** Who is told about a Church's billing (#1495): its Owner and everyone holding Finance. */
export interface BillingAudienceRepository {
  /** Their User ids, each once. */
  listBillingContacts(input: ListBillingContactsInput): Promise<UserId[]>;
  /** The Church's Owner, the only one told of the Terms: one id, or none. */
  listOwners(input: ListBillingContactsInput): Promise<UserId[]>;
  /** Whether the address is the Owner's or a Finance member's, in any case. */
  isBillingContactEmail(input: IsBillingContactEmailInput): Promise<boolean>;
  /** The Churches, by id; with `modules`, only those with any of them on. */
  listChurches(input: ListChurchesInput): Promise<AnnouncedChurch[]>;
}
