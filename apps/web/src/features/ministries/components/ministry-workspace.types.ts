export type MinistryTabPath =
  | '/app/ministries/$ministryId/operational'
  | '/app/ministries/$ministryId/members'
  | '/app/ministries/$ministryId/usual-setup'
  | '/app/ministries/$ministryId/event-groups'
  | '/app/ministries/$ministryId/settings';

export interface MinistryTab {
  to: MinistryTabPath;
  label: () => string;
  adminOnly?: boolean;
}

export interface MinistryWorkspaceProps {
  ministryId: string;
}
