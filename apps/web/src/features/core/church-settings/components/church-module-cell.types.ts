import type {
  ChurchModule,
  SetupProgress,
} from '@/features/core/church-settings/components/module-state-meaning.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

export type OpenCycle = GetChurchModules200['openCycles'][number];

export interface ModuleCellProps
  extends Pick<GetChurchModules200, 'memberRange'> {
  item: ChurchModule;
  /** How many Modules share the grid. */
  count: number;
  /** Names the line that says why the prices are these. */
  reasonId: string;
  /** While a Bill is overdue no off Module can be turned on. */
  turnOnBlocked: boolean;
  seesBills: boolean;
  /** How many; undefined for who may not see them, and while unread. */
  overdueBills: number | undefined;
  setupProgress: SetupProgress;
  /** The switch was used: nothing changes before its window confirms. */
  onFlip: () => void;
  onModulesChanged: () => void;
}
