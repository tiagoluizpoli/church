export type MinistryAccessLevel = 'leader' | 'volunteer';

export type AssigneeRoleLabel = string;

/** What `formatAssigneeRoleLabel` needs to know about one volunteer's standing. */
export interface AssigneeMembership {
  ministryAccessLevel: MinistryAccessLevel;
}

export interface FormatAssigneeRoleLabelInput {
  membership: AssigneeMembership | undefined;
}
