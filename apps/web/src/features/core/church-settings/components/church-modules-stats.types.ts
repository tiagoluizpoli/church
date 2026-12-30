import type { ChurchModule } from '@/features/core/church-settings/components/module-state-meaning.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

export interface ModulesStatsProps
  extends Pick<GetChurchModules200, 'memberRange'> {
  modules: ChurchModule[];
}
