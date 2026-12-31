export interface PathnameInput {
  pathname: string;
}

export interface DescribePlanningIntroInput {
  pathname: string;
  selectedCycle: SelectedCycle | null;
  schedulingOff: boolean;
}

export interface SelectedCycle {
  name: string;
  status: string;
}

export interface DescribeCycleInput {
  state: string;
  schedulingOff: boolean;
}

export interface PlanningIntroContent {
  title: string;
  description: string;
}

export interface CyclesActionsProps {
  pathname: string;
}
