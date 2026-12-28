import type {
  NextStepTexts,
  RetentionTexts,
} from '@/features/core/church-settings/components/module-texts.types';
import type {
  GetChurchModules200ModulesItem,
  GetSetupProgress200,
} from '@/infrastructure/api/churchAPI.schemas';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

export interface ChurchModule
  extends Omit<GetChurchModules200ModulesItem, 'module'> {
  module: SwitchableModule;
}

export interface TrialMeaningInput {
  item: ChurchModule;
  timeZone: string;
  proRatedCentavos: number | undefined;
  /** This month is paid for: said only to who may see the Church's bills. */
  isMonthPaid: boolean;
}

export interface TrialStateInput extends Pick<TrialMeaningInput, 'timeZone'> {
  item: Pick<ChurchModule, 'isOn' | 'trial' | 'free' | 'listPriceReais'>;
}

export interface OffDataTextInput {
  texts: RetentionTexts;
  dataRetention: ChurchModule['dataRetention'];
  cannotTurnOn: boolean;
}

/** Início's setup facts; undefined while unread, or for who may not see them. */
export type SetupProgress = GetSetupProgress200 | undefined;

export interface NextStepInput {
  item: Pick<ChurchModule, 'isOn' | 'locked' | 'turningOff'>;
  texts: NextStepTexts;
  setupProgress: SetupProgress;
}
