import type { Locale, TimeOfDay } from '@lunalabs/time';
import type {
  CycleCalendarTableRow,
  CycleEventGroup,
  CycleFormState,
  CycleSummary,
  PlanningTemplateSummary,
  SelectedCycle,
  TemplateFormState,
  TemplateTimeBlockDraft,
} from './planning-admin.types';
import type {
  GetCycle200EventsItemEventStatus,
  ListCycles200CyclesItemState,
  UpdateEventTemplateBody,
} from '@/infrastructure/api/churchAPI.schemas';

export interface DescribeTemplateInput {
  template: PlanningTemplateSummary;
  locale: Locale;
}

export interface TemplateFormFromTemplateInput {
  template: PlanningTemplateSummary;
}

export interface ErrorMessageInput {
  error: unknown;
}

export interface SelectedCycleIdInput {
  selectedCycleId: string | null;
}

export interface TemplateRequestBlocksInput {
  blocks: TemplateTimeBlockDraft[];
}

export interface CycleStateVariantInput {
  state: ListCycles200CyclesItemState;
}

export interface EventStatusVariantInput {
  status: GetCycle200EventsItemEventStatus;
}

export interface CycleFormValidityInput {
  cycleForm: CycleFormState;
}

export interface CycleEndValidityInput extends CycleFormValidityInput {
  /** The Church's today, `yyyy-MM-dd`. */
  today: string;
}

export interface TemplateFormValidityInput {
  templateForm: TemplateFormState;
}

export interface SelectedCycleInput {
  cycle: SelectedCycle | null | undefined;
}

export interface CyclesTableRowInput {
  cycle: CycleSummary;
  /** The Open Cycle running today, as the server named it. */
  currentCycleId?: string | null;
}

export interface TemplateLibraryTableRowInput {
  template: PlanningTemplateSummary;
  locale: Locale;
}

export interface CycleCalendarTableRowInput {
  eventGroup: CycleEventGroup;
}

export interface DescribeTemplateTimeBlockSpanInput {
  startTime: TimeOfDay;
  endTime: TimeOfDay;
}

export interface TemplateRequestBodyInput {
  form: TemplateFormState;
  precedences?: UpdateEventTemplateBody['precedences'];
}

export interface TemplateBlockErrors {
  /** Row keys whose label repeats another row's, ignoring case and spacing. */
  duplicateLabelKeys: Set<string>;
  /** Row keys whose start equals their end. */
  equalTimeKeys: Set<string>;
}

export interface StateBadgeProps {
  variant: 'secondary' | 'outline';
  className?: string;
}

export interface SuggestCycleNameInput {
  startDate: string;
  locale: Locale;
}

export interface ConflictingCycle {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
}

export interface OutsideEvent {
  id: string;
  title: string;
  start: string;
  end: string;
}

export interface CycleStateLabelInput {
  state: SelectedCycle['state'];
}

export interface EventStatusLabelInput {
  status: CycleEventGroup['event']['status'];
}

export interface TimeBlockCountInput {
  count: number;
}

export interface ErrorStatusInput {
  error: unknown;
}

export interface GroupRowsByWeekInput {
  rows: CycleCalendarTableRow[];
  timeZone: string;
}

export interface EventSpanLabelInput {
  start: string;
  end: string;
  timeZone: string;
}

export interface CanCancelEventTimeBlockInput {
  /** The Event allows block cancellation: Open Cycle, scheduled Event. */
  eventAllows: boolean;
  status: string;
  start: string;
}

export interface HasStartedInput {
  start: string;
}

export interface CanEditEventInput {
  cycleState: string;
  eventStatus: string;
  end: string;
}

export interface CanCancelEventInput {
  cycleState: string;
  eventStatus: string;
  start: string;
}

export interface ReviewWindowInput {
  start: string;
  end: string;
  /** Given for a Time block: its Event's start. */
  eventStart?: string;
  /** The Cycle's first day; its year goes unsaid. */
  cycleStart: string;
  timeZone: string;
}

export interface CanOpenEventInput {
  cycleState: string;
  eventStatus: string;
}
