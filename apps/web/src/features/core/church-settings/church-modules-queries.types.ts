import type { SwitchableModule } from '@/shared/utils/module-state.types';

export interface CancelTurnOffInput {
  module: SwitchableModule;
}

/** How the Module was found once a cancel was answered. */
export interface CancelTurnOffOutcome {
  isOn: boolean;
}

export interface ModulesChangedInput {
  /** Told after a save, and once a cancelled turn-off settles, failed or not. */
  onModulesChanged: () => void;
}
