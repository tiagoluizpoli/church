import type {
  GetChurchModules200,
  GetChurchModules200ModulesItem,
} from '@/infrastructure/api/churchAPI.schemas';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

export type OpenCycle = GetChurchModules200['openCycles'][number];

/** What each switched Module is wanted to be; only those that differ from what is stored. */
export type ModulesDraft = Partial<Record<SwitchableModule, boolean>>;

/** Something that happened to a Module and isn't plain from how it is now. */
export type ModuleNotice = 'already-changed' | 'cancel-too-late';

export interface ChurchModule
  extends Omit<GetChurchModules200ModulesItem, 'module'> {
  module: SwitchableModule;
}

export interface IsUnsavedInput {
  item: ChurchModule;
  draft: ModulesDraft;
}

export interface ModulesListProps {
  modules: ChurchModule[];
  openCycles: OpenCycle[];
}

export interface ModuleRowProps {
  item: ChurchModule;
  openCycles: OpenCycle[];
  isUnsaved: boolean;
  isSaving: boolean;
  notice: ModuleNotice | undefined;
  onFlip: () => void;
  onNotice: (notice: ModuleNotice | undefined) => void;
}

export interface TurnOffMeaningProps {
  openCycles: OpenCycle[];
}
