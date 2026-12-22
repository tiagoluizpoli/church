import type { PreviewNextBillBody } from '@/infrastructure/api/churchAPI.schemas';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

export interface CancelTurnOffInput {
  module: SwitchableModule;
}

/** How the Module was found once a cancel was answered. */
export interface CancelTurnOffOutcome {
  isOn: boolean;
}

export interface UseNextBillInput {
  changes: PreviewNextBillBody['changes'];
  /** Only for who may see the Church's bills. */
  enabled: boolean;
}
