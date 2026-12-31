import type {
  NextStepTexts,
  RetentionTexts,
  WaitingTexts,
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

export interface TurnOnMeaningInput {
  item: ChurchModule;
  timeZone: string;
  proRatedCentavos: number | undefined;
}

export interface TurnOffMeaningInput
  extends Pick<TurnOnMeaningInput, 'item' | 'timeZone'> {
  /** This month is paid for: said only to who may see the Church's bills. */
  isMonthPaid: boolean;
}

export interface WaitingTextInput extends Pick<TurnOnMeaningInput, 'timeZone'> {
  item: Pick<ChurchModule, 'locked' | 'turningOff'>;
  texts: WaitingTexts;
  /** The last day before it applies; null when only an Event holds it. */
  lastDayOn: string | null;
}

export interface FreeTodayInput extends Pick<InTrialInput, 'timeZone'> {
  item: ChurchModule;
}

export interface InTrialInput extends Pick<TurnOnMeaningInput, 'timeZone'> {
  trial: ChurchModule['trial'];
}

export interface PaymentNowInput extends Pick<TurnOnMeaningInput, 'timeZone'> {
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
