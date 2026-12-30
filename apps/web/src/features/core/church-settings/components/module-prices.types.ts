import type { ChurchModule } from '@/features/core/church-settings/components/module-state-meaning.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

export interface ModulePricesProps
  extends Pick<GetChurchModules200, 'memberRange'> {
  /** The ones with a price at some church size. */
  modules: ChurchModule[];
  /** Every one that is on, those with no price at any size included. */
  on: ChurchModule[];
}

export interface ModuleNameProps {
  item: ChurchModule;
}
