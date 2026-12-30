import type { ChurchModule } from '@/features/core/church-settings/components/module-state-meaning.types';
import type { ModuleResult } from '@/features/core/church-settings/components/module-texts.types';

export interface ResultNameProps {
  isOn: boolean;
  result: ModuleResult;
  className?: string;
}

export interface ModuleResultsProps {
  item: Pick<ChurchModule, 'module' | 'isOn'>;
  /** How many Modules share the grid: the more, the less each one says. */
  count: number;
}
