import type { ReactNode } from 'react';
import type { CyclePlannedCounts, SelectedCycle } from './planning-admin.types';
import type {
  SelectCycleInput,
  UsePlanningAdminResult,
} from './use-planning-admin';

export interface PlanningAdminProviderProps {
  children: ReactNode;
}

export type PlanningStep =
  | 'create-cycle'
  | 'template-and-review'
  | 'open-review';

export interface CycleSelectionModel {
  selectedCycleId: string | null;
  handleSelectCycle: (input: SelectCycleInput) => void;
  handleClearSelectedCycle: () => void;
}

export interface CycleHeaderNameAndStatus {
  name: string;
  status: SelectedCycle['state'];
}

export interface CycleHeaderPeriod {
  startDate: string;
  endDate: string;
}

export interface CycleHeaderModel {
  nameAndStatus: CycleHeaderNameAndStatus | null;
  period: CycleHeaderPeriod | null;
  counts: CyclePlannedCounts | null;
}

export interface PlanningTemplateLibraryStatsModel {
  totalCount: number;
}

export type CycleReviewCardModel = Pick<
  UsePlanningAdminResult,
  | 'selectedCycleId'
  | 'selectedCycle'
  | 'cycleDetailsLoading'
  | 'cycleDetailsError'
  | 'refetchCycleDetails'
  | 'cycleEvents'
  | 'plannedCounts'
  | 'deleteEventTimeBlockPending'
  | 'handleDeleteEventTimeBlock'
>;
