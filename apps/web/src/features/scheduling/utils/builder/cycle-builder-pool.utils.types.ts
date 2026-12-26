import type {
  CycleBuilderData,
  CycleBuilderEligibleVolunteerSummary,
  CycleBuilderShiftSummary,
} from '../../hooks/use-cycle-builder';

export type AnswerState = CycleBuilderEligibleVolunteerSummary['answerState'];

export interface PoolInput {
  data: CycleBuilderData;
  shift?: CycleBuilderShiftSummary;
  timeZone: string;
}

export interface RoleNamesOfInput {
  roles: CycleBuilderData['roles'];
  roleIds: CycleBuilderEligibleVolunteerSummary['qualifiedRoleIds'];
}
