import type { ChurchModule } from '@/features/core/church-settings/components/module-state-meaning.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

/** What the price table reads of a Module; Faturamento has no more than this. */
export type PricedModule = Pick<
  ChurchModule,
  'module' | 'isOn' | 'rangePrices'
>;

export interface ModulePricesProps
  extends Pick<GetChurchModules200, 'memberRange'> {
  /** The ones with a price at some church size. */
  modules: PricedModule[];
  /** Every one that is on, those with no price at any size included; none shows no total. */
  on: ChurchModule[];
}

export interface ModuleNameProps {
  item: PricedModule;
}

export type ModuleChipInput = Pick<PricedModule, 'module'>;
