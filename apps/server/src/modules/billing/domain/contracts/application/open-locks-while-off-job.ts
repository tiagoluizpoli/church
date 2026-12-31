import type { AppConfig } from '@church/app-config';
import type { IBillSettler } from './bill-settler';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface OpenLocksWhileOffJobDependencies {
  churchModuleRepository: Pick<ChurchModuleRepository, 'listHeldForDebt'>;
  billSettler: IBillSettler;
  unitOfWork: UnitOfWork;
  /** As often as Core looks at what waits, so none of it applies while off. */
  policy: Pick<
    AppConfig['moduleTurnOff'],
    'applyIntervalMs' | 'applyBatchSize'
  >;
}
