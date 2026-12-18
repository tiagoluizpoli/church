export interface PathnameInput {
  pathname: string;
}

export interface DescribePlanningIntroInput {
  pathname: string;
  selectedCycleName: string | null;
}

export interface PlanningIntroContent {
  title: string;
  description: string;
}

export interface CyclesActionsProps {
  pathname: string;
}
