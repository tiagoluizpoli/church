import type { AppConfig } from '@church/app-config';
import type { CalendarDay } from '@lunalabs/time';
import type { IBillingStanding } from '@/modules/billing/domain/contracts/application/billing-standing';
import type { BillRepository } from '@/modules/billing/domain/contracts/infrastructure/bill.repository';
import type { CourtesyRepository } from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type {
  NextBill,
  NoBillReason,
} from '@/modules/billing/domain/services/bill/next-bill.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type {
  IModuleSwitchBilling,
  ModuleListPrice,
} from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

/** A switch the caller hasn't confirmed yet. */
export interface ProposedModuleChange {
  module: string;
  isOn: boolean;
}

export interface PreviewNextBillInput {
  churchId: ChurchId;
  changes: readonly ProposedModuleChange[];
}

/** An on Module's Trial that still runs today, whenever it ends. */
export interface RunningTrial {
  module: string;
  /** The last day at no charge. */
  lastDay: CalendarDay;
}

/** An on Module whose turn-off waits. */
export interface WaitingTurnOff {
  module: string;
  /**
   * The day it goes off, in the Church's time zone; null once only a running
   * time block holds it.
   */
  day: CalendarDay | null;
}

/** What a paid Module costs today at every Member Range, on or off. */
export interface NextBillListPrice
  extends Pick<ModuleListPrice, 'module' | 'rangePrices'> {
  /** With the asked changes made. */
  isOn: boolean;
}

export type PreviewNextBillOutcome =
  | {
      kind: 'previewed';
      bill: NextBill;
      runningTrials: RunningTrial[];
      turningOff: WaitingTurnOff[];
      listPrices: NextBillListPrice[];
      /** Why next month gets no Bill; null when one is issued, at R$ 0 too. */
      noBillReason: NoBillReason | null;
      /** Only when `locked`: the overdue Bills, all to be paid for one to come after all. */
      overdueBills?: number;
    }
  | { kind: 'not-switchable' }
  /** A line's price is missing on the next Bill's 1st: no line is invented. */
  | { kind: 'price-missing' };

/** The next Bill, as the Church's Modules stand or as changes would leave them. */
export interface INextBillPreviewer {
  /** Changes nothing; the answer equals the one after confirming the changes. */
  preview(input: PreviewNextBillInput): Promise<PreviewNextBillOutcome>;
}

export interface NextBillPreviewerDependencies {
  churchRepository: ChurchRepository;
  churchModuleRepository: ChurchModuleRepository;
  /** The Church's Courtesy periods and Trials. */
  courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  priceTableRepository: PriceTableRepository;
  /** This month's Billed-month row: the days its Bill covers. */
  billRepository: Pick<BillRepository, 'findBilledMonth'>;
  /** For the count the list prices use: this month's highest, else a live one. */
  moduleSwitchBilling: IModuleSwitchBilling;
  /** Asked only while nothing but locked Modules is on. */
  billingStanding: Pick<IBillingStanding, 'countOverdueBills'>;
  switchableModules: readonly string[];
  /** Tells the Platform Operator of a missing price, with the Bill's month. */
  errorReporter: ErrorReporter;
  config: Pick<AppConfig, 'billing'>;
}
