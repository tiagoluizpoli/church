import type { AppConfig } from '@church/app-config';
import type { ModuleTrialRepository } from '@/modules/billing/domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { NextBill } from '@/modules/billing/domain/services/bill/next-bill.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { IModuleSwitchBilling } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';

/** A switch the caller hasn't confirmed yet. */
export interface ProposedModuleChange {
  module: string;
  isOn: boolean;
}

export interface PreviewNextBillInput {
  churchId: ChurchId;
  changes: readonly ProposedModuleChange[];
}

export type PreviewNextBillOutcome =
  | { kind: 'previewed'; bill: NextBill }
  | { kind: 'not-switchable' };

/** The next Bill, as the Church's Modules stand or as changes would leave them. */
export interface INextBillPreviewer {
  /** Changes nothing; the answer equals the one after confirming the changes. */
  preview(input: PreviewNextBillInput): Promise<PreviewNextBillOutcome>;
}

export interface NextBillPreviewerDependencies {
  churchRepository: ChurchRepository;
  churchModuleRepository: ChurchModuleRepository;
  moduleTrialRepository: ModuleTrialRepository;
  priceTableRepository: PriceTableRepository;
  /** For the count the list prices use: this month's highest, else a live one. */
  moduleSwitchBilling: IModuleSwitchBilling;
  switchableModules: readonly string[];
  config: Pick<AppConfig, 'billing'>;
}
