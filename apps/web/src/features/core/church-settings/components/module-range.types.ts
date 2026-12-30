import type { ModulePricesProps } from '@/features/core/church-settings/components/module-prices.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

export interface ModuleRangeProps
  extends ModulePricesProps,
    Pick<GetChurchModules200, 'memberCount'> {
  /** Goes on the sentence that says why the prices are these. */
  reasonId: string;
}
