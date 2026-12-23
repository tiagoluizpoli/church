import type { AppConfig } from '@church/app-config';
import type { IBillIssuer } from '@/modules/billing/domain/contracts/application/bill-issuer';
import type { BillRepository } from '@/modules/billing/domain/contracts/infrastructure/bill.repository';
import type { ModuleLockCommands } from '@/modules/core/domain/contracts/application/church-module-manager';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface IssueBillsJobDependencies {
  billRepository: Pick<BillRepository, 'listChurchesToBill'>;
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  billIssuer: IBillIssuer;
  /** Core's command for the Modules a new Bill left out as locked. */
  moduleLockCommands: Pick<ModuleLockCommands, 'turnOffAutomatically'>;
  unitOfWork: UnitOfWork;
  /** False with `BILLING_PROVIDER=off`: the job issues nothing. */
  issuesBills: boolean;
  policy: Pick<AppConfig['billing'], 'issueBillsIntervalMs'>;
}
