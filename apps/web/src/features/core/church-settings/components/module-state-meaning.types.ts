import type { RetentionTexts } from '@/features/core/church-settings/components/module-texts.types';
import type { GetChurchModules200ModulesItem } from '@/infrastructure/api/churchAPI.schemas';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

export interface ChurchModule
  extends Omit<GetChurchModules200ModulesItem, 'module'> {
  module: SwitchableModule;
}

export interface TrialMeaningInput {
  item: ChurchModule;
  timeZone: string;
  proRatedCentavos: number | undefined;
  /** A Bill is overdue, so the month isn't one already paid for. */
  owes: boolean;
}

export interface TrialStateInput extends Pick<TrialMeaningInput, 'timeZone'> {
  item: Pick<ChurchModule, 'isOn' | 'trial' | 'free' | 'listPriceReais'>;
}

export interface OffDataTextInput {
  texts: RetentionTexts;
  dataRetention: ChurchModule['dataRetention'];
  cannotTurnOn: boolean;
}
