import type {
  ChurchModule,
  OffDataTextInput,
  SetupProgress,
} from '@/features/core/church-settings/components/module-state-meaning.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

export type OpenCycle = GetChurchModules200['openCycles'][number];

/** Something that happened to a Module and isn't plain from how it is now. */
export type ModuleNotice = 'already-changed' | 'cancel-too-late';

export interface ModuleRowProps {
  item: ChurchModule;
  openCycles: OpenCycle[];
  isUnsaved: boolean;
  isSaving: boolean;
  notice: ModuleNotice | undefined;
  /** In centavos, shown only to who may see the Church's bills. */
  proRatedCentavos: number | undefined;
  /** While a Bill is overdue no off Module can be turned on. */
  turnOnBlocked: boolean;
  /** Has the next Bill beside the list, which tells the Trial and what is owed. */
  seesBills: boolean;
  setupProgress: SetupProgress;
  onFlip: () => void;
  onNotice: (notice: ModuleNotice | undefined) => void;
  onModulesChanged: () => void;
}

export interface TurnOffMeaningProps
  extends Pick<OffDataTextInput, 'texts' | 'dataRetention'> {
  openCycles: OpenCycle[];
  /** Whoever may see bills is told that turning off forgives none. */
  owesBill: boolean;
}
