import type { AppConfig } from '@church/app-config';
import type { IChurchModuleManager } from './church-module-manager';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';

/** The one change the job makes. */
export type AppliesModuleTurnOffs = Pick<IChurchModuleManager, 'applyTurnOffs'>;

export interface ApplyModuleTurnOffsJobDependencies {
  churchModuleRepository: ChurchModuleRepository;
  churchModuleManager: AppliesModuleTurnOffs;
  policy: AppConfig['moduleTurnOff'];
}
