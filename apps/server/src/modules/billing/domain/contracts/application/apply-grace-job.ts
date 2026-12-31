import type { AppConfig } from '@church/app-config';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type { IBillMoneyNotices } from './bill-money-notices';
import type { LogError } from './charge-failure-line';
import type {
  GraceRepository,
  StoredGraceTimeline,
  UnpaidDueBill,
} from '@/modules/billing/domain/contracts/infrastructure/grace.repository';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ModuleLockCommands } from '@/modules/core/domain/contracts/application/church-module-manager';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ApplyGraceJobDependencies {
  graceRepository: Pick<
    GraceRepository,
    | 'listChurchesWithUnpaidDue'
    | 'listUnpaidDue'
    | 'hasFailedAttemptNoticeSince'
    | 'hasTurnOffNoticeOn'
    | 'recordGraceNotice'
    | 'recordLockAsked'
    | 'recordDebtReminder'
  >;
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findBillingGracePeriodDays' | 'findBillingSwitch'
  >;
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  /** Core asks the Lock of every paid Module that is on (spec #1552, section 6). */
  moduleLockCommands: Pick<ModuleLockCommands, 'requestLock'>;
  moneyNotices: Pick<
    IBillMoneyNotices,
    'tellGraceNotice' | 'tellDebtStillOwed'
  >;
  unitOfWork: UnitOfWork;
  policy: Pick<AppConfig['billing'], 'applyGraceIntervalMs'>;
  logError: LogError;
}

export interface ApplyToChurchInput {
  churchId: ChurchId;
  at: Instant;
  graceDays: number;
  /** When billing last came back on; null if it never was off. */
  backOnAt: Instant | null;
}

/** One Church's run, inside its transaction and under its lock. */
export interface ChurchRunInput {
  churchId: ChurchId;
  at: Instant;
  timeZone: string;
  today: CalendarDay;
  /** From 08:00 the Church's time: before it, a notice due today waits (#2007). */
  isNoticeTime: boolean;
  nothingToLock: boolean;
  graceDays: number;
  backOnAt: Instant | null;
  tx: TransactionContext;
}

export interface ApplyToBillInput extends ChurchRunInput {
  bill: UnpaidDueBill;
}

/** What one overdue Bill did today. */
export interface BillOutcome {
  overdue: boolean;
  /** A notice about it went out today, now or in an earlier run. */
  noticedToday: boolean;
}

export interface RemindOfDebtInput extends ChurchRunInput {
  /** The Church's overdue Bills: the reminder sums them. */
  overdue: UnpaidDueBill[];
}

/** When each notice of the current timeline went out; all null before any. */
export type SentGraceInstants = Pick<
  StoredGraceTimeline,
  'firstNoticeSentAt' | 'reminderSentAt' | 'lastNoticeSentAt'
>;

export interface SentDaysOfInput {
  sent: SentGraceInstants;
  /** The Church's. */
  timeZone: string;
}
