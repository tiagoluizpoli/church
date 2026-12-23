import type {
  CycleBuilderAssignment,
  CycleBuilderEligibleVolunteerSummary,
  CycleBuilderShiftSummary,
} from '../../hooks/use-cycle-builder';

export interface CountWorkloadInput {
  assignments: CycleBuilderAssignment[];
}

export interface RankVolunteersForShiftRoleInput {
  shift: CycleBuilderShiftSummary;
  roleId: string;
  assignments: CycleBuilderAssignment[];
}

export interface ShiftRoleRanking {
  ids: string[];
  idealVolunteerId?: string;
}

export interface LastServedAtInput {
  volunteer: CycleBuilderEligibleVolunteerSummary;
}
