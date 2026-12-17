import type { AppConfig } from '@church/app-config';
import type { AnswerStatus } from '@church/domain-rules/answer-status';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type { AvailabilityCheckState } from '../../entities/availability-check';
import type { FlaggedBlock } from '../../errors/ask-blocked-flagged-shifts';
import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type {
  IAvailabilityOpener,
  LockAskingScheduleInput,
  OpenedCheck,
} from './availability-opener';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { Cycle } from '@/modules/core/domain/entities/cycle';
import type {
  ActiveMinistryMembership,
  AskRecordRow,
  AvailabilityCheckRepository,
  ScheduleScopeInput,
  ServedShiftRow,
} from '@/modules/scheduling/domain/contracts/infrastructure/availability-check.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface AskScheduleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  answerBy?: CalendarDay;
}

export interface SetDeadlineInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  answerBy: CalendarDay | null;
}

export interface AskScheduleResult {
  createdCheckCount: number;
  notifiedVolunteerCount: number;
  rolesWithoutHolders: AskPreviewRoleWithoutHolders[];
}

export interface RemindScheduleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
}

export interface RemindScheduleResult {
  remindedCount: number;
  newCheckCount: number;
  remindAvailableAt: Instant;
}

export { ANSWER_STATUS_OPTIONS } from '@church/domain-rules/answer-status';
export type { AnswerStatus };

export interface ListCycleCheckStatusesInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
  /** Keeps one answer status. */
  status?: AnswerStatus;
  /** Case-insensitive Volunteer name search. */
  q?: string;
  cursor?: string;
  /** Page size; omitted answers every matching Volunteer. */
  limit?: number;
}

/** One asked Volunteer: an existing, non-withdrawn check on an active membership. */
export interface CheckStatusRow {
  volunteerId: string;
  volunteerName: string;
  state: AvailabilityCheckState;
  confirmedAt?: Instant;
  unavailableShiftCount: number;
  /** Shifts needing a Role the Volunteer holds: the "3 of 12" basis. */
  shiftCount: number;
}

export interface CycleCheckStatuses {
  asked: number;
  confirmed: number;
  /** Who Remind would reach now: every not-confirmed check while asking; once published, only those with an open-spot Shift. */
  remindable: number;
  answerBy: CalendarDay | null;
  /** When Remind is next allowed; `null` while it is allowed now. */
  remindAvailableAt: Instant | null;
  /** Asked Volunteers per answer status, ignoring the filters and the cursor. */
  counts: Record<AnswerStatus, number>;
  /** The page of matching Volunteers, ordered by name then id. */
  statuses: CheckStatusRow[];
  /** Position after the last returned row; null on the last page. */
  nextCursor: string | null;
}

export interface GetAskPreviewInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
}

export interface AskPreviewRoleWithoutHolders {
  roleId: RoleId;
  roleName: string;
  shiftCount: number;
}

/** What an Ask would cover; the Ministry serving nothing reads as zeroes. */
export interface AskPreview {
  eligibleVolunteerCount: number;
  shiftCount: number;
  eventCount: number;
  flaggedBlocks: FlaggedBlock[];
  rolesWithoutHolders: AskPreviewRoleWithoutHolders[];
}

export interface IAvailabilityCheckManager {
  getAskPreview(input: GetAskPreviewInput): Promise<AskPreview>;
  askSchedule(input: AskScheduleInput): Promise<AskScheduleResult>;
  remindSchedule(input: RemindScheduleInput): Promise<RemindScheduleResult>;
  /** Set, move or clear the Deadline silently: no Notification is enqueued. */
  setDeadline(input: SetDeadlineInput): Promise<void>;
  listCycleCheckStatuses(
    input: ListCycleCheckStatusesInput,
  ): Promise<CycleCheckStatuses>;
}

export interface DbAvailabilityCheckManagerDependencies {
  participationRepository: MinistryParticipationRepository;
  availabilityCheckRepository: AvailabilityCheckRepository;
  cycleRepository: CycleRepository;
  ministryRepository: MinistryRepository;
  churchRepository: ChurchRepository;
  availabilityOpener: IAvailabilityOpener;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  unitOfWork: UnitOfWork;
  config: AppConfig;
}

export interface RemindAvailableAtInput {
  lastRemindedAt: Instant | null;
}

export interface EnsureAnswerByAheadInput {
  answerBy?: CalendarDay | null;
  timeZone: string;
}

export interface EnsureCycleAskableInput {
  cycle: Cycle;
  timeZone: string;
  transition: string;
}

export interface LockAskingOrRefuseInput extends LockAskingScheduleInput {
  transition: string;
  /** Lets an asked, published Schedule through instead of refusing it. */
  allowPublished?: boolean;
}

export interface LockedSchedule {
  askRecord: AskRecordRow;
  /** The asked Schedule is published (only with `allowPublished`). */
  published: boolean;
}

export interface OpenChecksInput extends ScheduleScopeInput {
  tx: TransactionContext;
  eligible: ActiveMinistryMembership[];
}

export interface NotifyOpenedInput extends ScheduleScopeInput {
  tx: TransactionContext;
  eligible: ActiveMinistryMembership[];
  created: OpenedCheck[];
}

export interface OpenChecksResult {
  createdCheckCount: number;
  notifiedVolunteerCount: number;
}

export interface FlaggedBlocksOfInput {
  servedShifts: ServedShiftRow[];
}

export interface CompareRowsInput {
  left: CheckStatusRow;
  right: CheckStatusRow;
}

export interface PagedStatuses {
  statuses: CheckStatusRow[];
  nextCursor: string | null;
}

export interface PageStatusesInput {
  statuses: CheckStatusRow[];
  status?: AnswerStatus;
  q?: string;
  cursor?: string;
  limit?: number;
}
