import { BillIssuer } from '@/modules/billing/application/bill-issuer';
import { DrizzleBillRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill.repository';
import { DrizzleBillingProfileRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-profile.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import type {
  ErrorReport,
  ErrorReporter,
} from '@/shared/domain/contracts/infrastructure/error-reporter';
import { testDb as db } from '@/tests/integration/repositories/setup';

/** Keeps every report in memory, in the order made. */
export class RecordingErrorReporter implements ErrorReporter {
  readonly reports: ErrorReport[] = [];

  report(report: ErrorReport): void {
    this.reports.push(report);
  }
}

/** The fake's smallest charge, R$ 5,00, as the composition root gives the issuer. */
export const FAKE_MINIMUM_CHARGE_CENTS = 500;

export interface BuildBillIssuerInput {
  switchableModules: readonly string[];
  errorReporter?: ErrorReporter;
  /** False is `BILLING_PROVIDER=off`. */
  issuesBills?: boolean;
}

/** Billing's issuing step as the composition root builds it, with a provider on. */
export function buildBillIssuer({
  switchableModules,
  errorReporter = new RecordingErrorReporter(),
  issuesBills = true,
}: BuildBillIssuerInput) {
  return new BillIssuer({
    churchRepository: new DrizzleChurchRepository({ db }),
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    moduleTrialRepository: new DrizzleModuleTrialRepository({ db }),
    memberCountRepository: new DrizzleMemberCountRepository({ db }),
    priceTableRepository: new DrizzlePriceTableRepository({ db }),
    billingProfileRepository: new DrizzleBillingProfileRepository({ db }),
    billRepository: new DrizzleBillRepository({ db }),
    errorReporter,
    switchableModules,
    issuesBills,
    minimumChargeCents: FAKE_MINIMUM_CHARGE_CENTS,
  });
}
