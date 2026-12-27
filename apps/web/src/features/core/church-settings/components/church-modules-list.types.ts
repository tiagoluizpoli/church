import type { OpenCycle } from '@/features/core/church-settings/components/church-module-row.types';
import type { ChurchTerms } from '@/features/core/church-settings/components/church-modules-terms.types';
import type {
  ChurchModule,
  SetupProgress,
} from '@/features/core/church-settings/components/module-state-meaning.types';
import type { UpdateChurchModulesBody } from '@/infrastructure/api/churchAPI.schemas';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

/** What each switched Module is wanted to be; only those that differ from what is stored. */
export type ModulesDraft = Partial<Record<SwitchableModule, boolean>>;

export interface IsUnsavedInput {
  item: ChurchModule;
  draft: ModulesDraft;
}

/** This month's pro-rated amount of each Module the unsaved switches turn on. */
export type ProRatedAmounts = Partial<Record<SwitchableModule, number>>;

export interface ModulesListProps {
  modules: ChurchModule[];
  openCycles: OpenCycle[];
  terms: ChurchTerms;
  turnOnBlocked: boolean;
  /** The Terms alert's "the Owner must accept" sentence, which explains a waiting Confirm. */
  ownerNeededId: string;
  /** Told each time the unsaved switches change. */
  onChanges: (changes: ModuleChange[]) => void;
  /** Only for who may see the Church's bills. */
  proRated: ProRatedAmounts;
  /** Whether the next Bill shows beside the list. */
  seesBills: boolean;
  /** What Início's setup steps still ask for. */
  setupProgress: SetupProgress;
  onModulesChanged: () => void;
}

/** An unsaved switch, as `previewNextBill` and `updateChurchModules` take it. */
export type ModuleChange = UpdateChurchModulesBody['changes'][number];
