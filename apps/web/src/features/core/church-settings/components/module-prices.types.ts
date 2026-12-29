import type { ChurchModule } from '@/features/core/church-settings/components/module-state-meaning.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

export interface ModulePricesProps
  extends Pick<GetChurchModules200, 'memberRange' | 'memberCount'> {
  /** The ones with a price at some church size. */
  modules: ChurchModule[];
}
