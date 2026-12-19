import type { SwitchableModule } from '@/shared/utils/module-state.types';

export interface CancelTurnOffInput {
  module: SwitchableModule;
}

/** How the Module was found once a cancel was answered. */
export interface CancelTurnOffOutcome {
  isOn: boolean;
}
