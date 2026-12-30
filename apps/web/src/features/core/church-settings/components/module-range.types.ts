import type { ModulePricesProps } from '@/features/core/church-settings/components/module-prices.types';

export interface ModuleRangeProps extends ModulePricesProps {
  /** Goes on the sentence that says why the prices are these. */
  reasonId: string;
}
