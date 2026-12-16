import type {
  CycleEventGroup,
  CyclePlannedCounts,
  CycleSummary,
  PlanningTemplateSummary,
  SelectedCycle,
} from './planning-admin.types';
import type { DeleteEventTimeBlockInput } from './use-planning-admin-mutations';
import type {
  ListCycles200Counts,
  ListCycles200Next,
} from '@/infrastructure/api/churchAPI.schemas';

export interface SelectCycleInput {
  cycleId: string;
}

export interface UsePlanningAdminResult {
  isAccessDenied: boolean;
  cycles: CycleSummary[];
  /** The server's per-state counts of every Cycle; null until they load. */
  cycleCounts: ListCycles200Counts | null;
  /** The month to plan next; preloaded with the route, so stable from first paint. */
  cycleNext: ListCycles200Next | null;
  templates: PlanningTemplateSummary[];
  selectedCycleId: string | null;
  selectedCycle: SelectedCycle | null;
  /** Every owned Event, cancelled ones included. */
  cycleEvents: CycleEventGroup[];
  /** The server's counts of what is still planned; null until they load. */
  plannedCounts: CyclePlannedCounts | null;
  cyclesLoading: boolean;
  /** The list read failed for a reason other than missing access. */
  cyclesError: boolean;
  refetchCycles: () => void;
  templatesLoading: boolean;
  cycleDetailsLoading: boolean;
  cycleDetailsError: unknown;
  refetchCycleDetails: () => void;
  deleteEventTimeBlockPending: boolean;
  handleSelectCycle: (input: SelectCycleInput) => void;
  handleClearSelectedCycle: () => void;
  handleDeleteEventTimeBlock: (input: DeleteEventTimeBlockInput) => void;
}
