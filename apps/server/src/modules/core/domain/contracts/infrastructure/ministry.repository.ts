import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { CycleId } from '../../branded-ids/cycle-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  Ministry,
  MinistryListCounts,
  MinistryListStatus,
} from '../../entities/ministry';
import type { ModulesOn } from '../../module-state.types';
import type { ListAccess } from '../../permissions/permission-question';
import type { NotificationMinistryOption } from '@/modules/core/domain/contracts/application/notification-manager';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListMinistriesNamedInNotificationsInput {
  userId: UserId;
  churchId: ChurchId;
  tx?: TransactionContext;
}

export interface MinistryRepository {
  getById(input: GetMinistryByIdInput): Promise<Ministry>;
  /** The owner's notices' named Ministries that still exist, by current name then id. */
  listNamedInNotifications(
    input: ListMinistriesNamedInNotificationsInput,
  ): Promise<NotificationMinistryOption[]>;

  /** Active Ministries only, alphabetical ignoring case. */
  listByChurch(input: ListMinistriesByChurchInput): Promise<Ministry[]>;

  /** The active Ministries the caller may see, in the order of `listByChurch`. */
  listVisible(input: ListVisibleMinistriesInput): Promise<Ministry[]>;

  /**
   * One page of active Ministries, alphabetical ignoring case then by id,
   * after the search and status filters; `counts` cover all the caller may see.
   */
  listPage(input: ListMinistryPageInput): Promise<MinistryPageRecord>;

  /**
   * Which of these Ministries have a Usual setup block needing review, by the
   * rule of `usualSetupNeedsReview`, in no particular order.
   */
  listNeedingReviewIds(
    input: ListMinistriesNeedingReviewInput,
  ): Promise<MinistryId[]>;

  /** Throws `MinistryNameInUseError` when an active Ministry has the name, ignoring case. */
  create(input: CreateMinistryRecordInput): Promise<Ministry>;

  /** Renames an active Ministry; `NotFoundError` when archived or out of scope. */
  rename(input: RenameMinistryRecordInput): Promise<Ministry>;

  /**
   * Locks an active Ministry for the transaction: `share` for a new-use write,
   * `update` for archive, so the two serialize. `NotFoundError` when archived
   * or out of scope.
   */
  lockActive(input: LockActiveMinistryInput): Promise<Ministry>;

  /**
   * Distinct Cycles, not Draft, with an Event that ends after `now` where the
   * Ministry serves a live block: its work under way. Archive and Scheduling's
   * serving read share it.
   */
  listUnendedParticipationCycles(
    input: ListUnendedParticipationCyclesInput,
  ): Promise<ParticipationCycle[]>;

  /** Sets the archive marker; identity, name and children are kept. */
  archive(input: ArchiveMinistryRecordInput): Promise<void>;
}

export interface GetMinistryByIdInput {
  churchId: ChurchId;
  id: MinistryId;
  tx?: TransactionContext;
}

export interface ListMinistriesByChurchInput {
  churchId: ChurchId;
  /** Narrows the list to these Ministries when given. */
  ids?: MinistryId[];
  tx?: TransactionContext;
}

export interface ListVisibleMinistriesInput {
  churchId: ChurchId;
  /** Any Module's permission: other lists offer these Ministries too. */
  visibleTo: ListAccess;
}

export interface ListMinistriesNeedingReviewInput {
  churchId: ChurchId;
  /** Only these Modules' answers flag a Ministry. */
  modulesOn: ModulesOn;
  ministryIds: MinistryId[];
}

export interface ListMinistryPageInput {
  churchId: ChurchId;
  /** Only these Modules' answers flag a Ministry. */
  modulesOn: ModulesOn;
  visibleTo: ListAccess;
  /** Case-insensitive literal substring of the name. */
  search?: string;
  status: MinistryListStatus;
  cursor?: string;
  limit: number;
}

export interface MinistryPageRecord {
  ministries: Ministry[];
  nextCursor?: string;
  counts: MinistryListCounts;
}

export interface CreateMinistryRecordInput {
  churchId: ChurchId;
  name: string;
  tx?: TransactionContext;
}

export interface RenameMinistryRecordInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  name: string;
  tx?: TransactionContext;
}

export interface LockActiveMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  strength: 'share' | 'update';
  tx: TransactionContext;
}

export interface ListUnendedParticipationCyclesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  now: Instant;
  tx?: TransactionContext;
}

export interface ParticipationCycle {
  cycleId: CycleId;
  cycleName: string;
  /** When the last Event the Ministry serves in it ends. */
  lastEnd: Instant;
}

export interface ArchiveMinistryRecordInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  archivedAt: Instant;
  tx: TransactionContext;
}
