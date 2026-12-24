import type { ReactNode } from 'react';
import type {
  GetChurchModules200,
  GetChurchModules200ModulesItem,
  UpdateChurchModulesBody,
} from '@/infrastructure/api/churchAPI.schemas';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

export type OpenCycle = GetChurchModules200['openCycles'][number];

/** The Church's member count and Member Range, as the Modules read gives them. */
export type ChurchRange = Pick<
  GetChurchModules200,
  'memberCount' | 'memberRange'
>;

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

/** The Terms of Use in effect, as the caller reads them; null with none. */
export type ChurchTerms = GetChurchModules200['terms'];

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
  onModulesChanged: () => void;
}

export interface ChurchModulesPageProps
  extends Pick<
    ModulesListProps,
    'onChanges' | 'proRated' | 'onModulesChanged'
  > {
  /** The next Bill beside the list; null for who may not see the Church's bills. */
  billPanel: ReactNode;
  /** Billing's alert under the header; null for who may not see the Church's bills. */
  billingAlert: ReactNode;
  /** The header's Member Range and member count. */
  renderRange: (range: ChurchRange) => ReactNode;
}

/** An unsaved switch, as `previewNextBill` and `updateChurchModules` take it. */
export type ModuleChange = UpdateChurchModulesBody['changes'][number];

export interface TermsAlertProps {
  terms: NonNullable<ChurchTerms>;
  ownerNeededId: string;
}

export interface AnnouncedTermsLineProps {
  announced: NonNullable<NonNullable<ChurchTerms>['announced']>;
}

export interface TermsLinkProps {
  version: string;
}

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
  onFlip: () => void;
  onNotice: (notice: ModuleNotice | undefined) => void;
  onModulesChanged: () => void;
}

export interface TrialMeaningInput {
  item: ChurchModule;
  timeZone: string;
  proRatedCentavos: number | undefined;
}

export interface RetentionPeriodInput {
  months: number;
}

export interface RetentionDayInput {
  day: string;
}

/** A Module's own words that speak of its data. */
export interface RetentionTexts {
  turnOffRetention: (input: RetentionPeriodInput) => string;
  offKept: (input: RetentionPeriodInput) => string;
  offTold: (input: RetentionDayInput) => string;
  offToldRefused: (input: RetentionDayInput) => string;
  offDeleted: (input: RetentionDayInput) => string;
}

export interface OffDataTextInput {
  texts: RetentionTexts;
  dataRetention: ChurchModule['dataRetention'];
  cannotTurnOn: boolean;
}

export interface TurnOffMeaningProps
  extends Pick<OffDataTextInput, 'texts' | 'dataRetention'> {
  openCycles: OpenCycle[];
}
