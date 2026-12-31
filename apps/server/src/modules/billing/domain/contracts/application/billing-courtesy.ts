import type { CalendarDay, Instant } from '@lunalabs/time';
import type { BillRepository } from '@/modules/billing/domain/contracts/infrastructure/bill.repository';
import type { CourtesyRepository } from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import type { CourtesyPeriod } from '@/modules/billing/domain/services/courtesy/courtesy.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { OperatorActionRepository } from '@/modules/core/domain/contracts/infrastructure/operator-action.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

interface CourtesyCommandBase {
  /** The Church's slug. */
  church: string;
  /** The configured Platform Operator's User. */
  operatorId: string;
  /** Already checked: trimmed, 1 to 500 characters. */
  reason: string;
  /** False previews: nothing is written. */
  confirm: boolean;
}

export interface GrantCourtesyInput extends CourtesyCommandBase {
  /** The last day in force; null is open-ended. */
  until: CalendarDay | null;
}

export interface EndCourtesyInput extends CourtesyCommandBase {
  /** The new last day; null is the earliest allowed. */
  on: CalendarDay | null;
}

/** An unpaid Bill the Courtesy leaves owed. */
export interface CourtesyUnpaidBill {
  month: CalendarDay;
  totalCentavos: number;
  overdue: boolean;
}

/** What a grant or an end does, worked out under the Church's lock. */
export interface CourtesyPlan {
  churchName: string;
  /** No Church gets a Bill, with a Courtesy or not. */
  isBillingOff: boolean;
  /** Whether a Courtesy was in force: the change moves its end. */
  running: boolean;
  /** The new last day; null is open-ended. */
  until: CalendarDay | null;
  /** The first month that gets no Bill from now; null with none. */
  firstFreeMonth: CalendarDay | null;
  /** The first Bill's day after it; null while open-ended or billing is off. */
  firstBillOn: CalendarDay | null;
  /** This month, when it has no Billed-month row yet and still gets a Bill: null while billing is off. */
  stillBilledMonth: CalendarDay | null;
  unpaidBills: CourtesyUnpaidBill[];
  /** Locked Modules on: the Lock stays, and they go off on the 1st. */
  lockedModules: string[];
  /** Modules on whose Lock waits: it still applies, as a Lock does. */
  lockWaitingModules: string[];
}

export type CourtesyOutcome =
  | { kind: 'planned'; plan: CourtesyPlan }
  | { kind: 'done'; plan: CourtesyPlan }
  | { kind: 'too-soon'; earliest: CalendarDay }
  /** The same end as now: nothing written. */
  | { kind: 'unchanged'; until: CalendarDay | null }
  /** end-courtesy with no Courtesy in force. */
  | { kind: 'none' }
  /** end-courtesy to a day after the end now. */
  | { kind: 'later' };

/** The Platform Operator's Courtesy commands (spec #1554, section 4). */
export interface IBillingCourtesy {
  grant(input: GrantCourtesyInput): Promise<CourtesyOutcome>;
  end(input: EndCourtesyInput): Promise<CourtesyOutcome>;
}

export interface BillingCourtesyDependencies {
  churchRepository: Pick<ChurchRepository, 'getBySlug'>;
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  courtesyRepository: Pick<
    CourtesyRepository,
    'findFacts' | 'start' | 'changeEnd'
  >;
  billRepository: Pick<BillRepository, 'findBilledMonth' | 'listChurchBills'>;
  churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findBillingSwitch'
  >;
  operatorActions: OperatorActionRepository;
  unitOfWork: UnitOfWork;
}

/** One command's change: the new end, worked out from the facts under the lock. */
export interface CourtesyChange {
  churchId: ChurchId;
  /** The period in force now; null to start one. */
  running: CourtesyPeriod | null;
  until: CalendarDay | null;
}

export interface RunCourtesyCommandInput {
  church: string;
  operatorId: string;
  reason: string;
  confirm: boolean;
  kind: 'courtesy_granted' | 'courtesy_ended';
  /** Decides the change from the clock and facts read under the lock. */
  decide: (facts: CourtesyDecisionFacts) => CourtesyDecision;
}

export interface CourtesyDecisionFacts {
  earliest: CalendarDay;
  running: CourtesyPeriod | null;
}

export type CourtesyDecision =
  | { kind: 'change'; until: CalendarDay | null }
  | Exclude<CourtesyOutcome, { kind: 'planned' } | { kind: 'done' }>;

export interface PlanOfInput {
  change: CourtesyChange;
  churchName: string;
  /** A month that had started by then never gets a Bill. */
  churchCreatedAt: Instant;
  periods: CourtesyPeriod[];
  timeZone: string;
  today: CalendarDay;
  tx: TransactionContext;
}
