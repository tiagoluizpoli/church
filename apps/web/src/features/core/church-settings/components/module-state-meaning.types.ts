import type {
  NextStepTexts,
  RetentionTexts,
} from '@/features/core/church-settings/components/module-texts.types';
import type {
  GetChurchModules200,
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

export interface InTrialInput extends Pick<TrialMeaningInput, 'timeZone'> {
  trial: ChurchModule['trial'];
}

export interface PaymentNowInput extends Pick<TrialMeaningInput, 'timeZone'> {
  item: Pick<ChurchModule, 'isOn' | 'trial' | 'free' | 'listPriceReais'>;
  cannotTurnOn: boolean;
  /** When a turn-off that waits applies; null while none does. */
  stops: string | null;
}

export interface PaymentNow {
  today: string;
  later: string | null;
}

export interface NextSizePriceInput
  extends Pick<ChurchModule, 'rangePrices'>,
    Pick<GetChurchModules200, 'memberRange'> {}

export interface OffDataLineInput {
  dataRetention: ChurchModule['dataRetention'];
  cannotTurnOn: boolean;
}

export interface OffDataLine {
  text: string;
  isWarning: boolean;
}

export interface OffDataTextInput extends OffDataLineInput {
  texts: RetentionTexts;
}

/** Início's setup facts; undefined while unread, or for who may not see them. */
export type SetupProgress = GetSetupProgress200 | undefined;

export interface NextStepInput {
  item: Pick<ChurchModule, 'isOn' | 'locked' | 'turningOff'>;
  texts: NextStepTexts;
  setupProgress: SetupProgress;
}
