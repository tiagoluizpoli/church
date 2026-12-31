import type { CalendarDay, Instant } from '@lunalabs/time';
import type { BillRepository } from '@/modules/billing/domain/contracts/infrastructure/bill.repository';
import type { BillingProfileRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-profile.repository';
import type { CourtesyRepository } from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { ModuleTrial } from '@/modules/billing/domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { BillPriceMissingError } from '@/modules/billing/domain/errors/bill-price-missing-error';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** Asked under the Church lock, in the transaction that writes the Bill. */
export interface IssueMissingBillInput {
  churchId: ChurchId;
  /** Now: the month it falls in, in the Church's time zone, is the one issued. */
  at: Instant;
  tx: TransactionContext;
}

export type IssueMissingBillOutcome =
  /** The month has its Billed-month row, or needs none. */
  | { kind: 'settled' }
  /**
   * The month's Billed-month row was written now. The paid Modules locked at
   * its first instant minus one, or whose Lock waited then, got no line for
   * it: the caller asks Core to turn them off automatically.
   */
  | { kind: 'issued'; lockedModules: readonly string[] }
  /** A line's price is missing: nothing was written, and it was reported. */
  | { kind: 'price-missing'; error: BillPriceMissingError };

/**
 * The one issuing step: the issue-first question and `billing.issue-bills`
 * both go through it (spec #1551, section 4).
 */
export interface IBillIssuer {
  /** Issues the Church's missing Bill for the month that has started, once. */
  issueMissing(input: IssueMissingBillInput): Promise<IssueMissingBillOutcome>;
}

export interface BillIssuerDependencies {
  churchRepository: ChurchRepository;
  churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
  /** The Church's Courtesy periods and Trials. */
  courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  memberCountRepository: MemberCountRepository;
  priceTableRepository: PriceTableRepository;
  billingProfileRepository: BillingProfileRepository;
  billRepository: BillRepository;
  errorReporter: ErrorReporter;
  switchableModules: readonly string[];
  /** False with `BILLING_PROVIDER=off`: nothing is issued, no month is settled. */
  issuesBills: boolean;
  /** The provider's smallest charge: a Bill below it is issued forgiven (N1). */
  minimumChargeCents: number;
}

export interface ModuleStatesInput {
  churchId: ChurchId;
  trials: readonly ModuleTrial[];
  tx: TransactionContext;
}

export interface MemberCountOfInput {
  churchId: ChurchId;
  tx: TransactionContext;
  /** The month before the Bill's: its highest count. */
  lastMonth: CalendarDay;
}
