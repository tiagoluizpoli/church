import type { CalendarDay, Instant } from '@lunalabs/time';
import type {
  GraceRepository,
  UnpaidDueBill,
} from '@/modules/billing/domain/contracts/infrastructure/grace.repository';
import type { GraceDates } from '@/modules/billing/domain/services/grace/grace-dates.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface HasOverdueBillInput {
  churchId: ChurchId;
  at: Instant;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface GetBillingStandingInput {
  churchId: ChurchId;
  /** An invalid Grace Period setting is logged, never shown. */
  logError: (message: string) => void;
}

/** An overdue Bill on the Faturamento ruler: Vencimento, Aviso, Último aviso, Só para consulta. */
export interface OverdueBillView extends GraceDates {
  billId: string;
  /** The month it covers: its 1st. */
  month: CalendarDay;
  amountCentavos: number;
  dueOn: CalendarDay;
  /** False without a payer: it can't be paid before the Dados de cobrança. */
  hasPayer: boolean;
  /** Days since its timeline start, in the Church's time zone. */
  daysLate: number;
}

export interface BillingStandingView {
  /** Oldest due day first; empty while nothing is overdue. */
  overdueBills: OverdueBillView[];
  /** Overdue with no paid Module on: no Lock is threatened; false with nothing overdue. */
  nothingToLock: boolean;
  /**
   * The 1st on which its locked Modules are turned off unless it pays; null
   * with nothing overdue.
   */
  lockedModulesOffOn: CalendarDay | null;
}

/** A Church's overdue Bills now; never empty. */
export interface OverdueBillsNow {
  timeZone: string;
  /** Today in the Church's time zone. */
  today: CalendarDay;
  hasPaidModuleOn: boolean;
  bills: UnpaidDueBill[];
  /** When billing last came back on; null if it never was off. */
  backOnAt: Instant | null;
}

export interface OverdueAmongInput {
  bills: UnpaidDueBill[];
  timeZone: string;
  today: CalendarDay;
  backOnAt: Instant | null;
}

export interface OverdueBillViewInput {
  bill: UnpaidDueBill;
  overdue: OverdueBillsNow;
  graceDays: number;
}

export interface BillingStandingDependencies {
  graceRepository: GraceRepository;
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findBillingGracePeriodDays' | 'findBillingSwitch'
  >;
  churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
}

/**
 * The overdue rule as Billing answers it (spec #1552, sections 5 and 6): the
 * turn-on refusal, `turnOnBlocked` and `getBillingStanding` ask it. While
 * billing is off nothing is overdue (#1912).
 */
export interface IBillingStanding {
  /** Whether any Bill of the Church is overdue at `at`. */
  hasOverdueBill(input: HasOverdueBillInput): Promise<boolean>;
  /** How many of them are. */
  countOverdueBills(input: HasOverdueBillInput): Promise<number>;
  /** The Church's overdue Bills with their Grace Period dates, now. */
  getStanding(input: GetBillingStandingInput): Promise<BillingStandingView>;
}
