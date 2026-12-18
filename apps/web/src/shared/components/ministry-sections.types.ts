import type { ComponentType } from 'react';

export type MinistryTabPath =
  | '/app/ministries/$ministryId/operational'
  | '/app/ministries/$ministryId/members'
  | '/app/ministries/$ministryId/usual-setup'
  | '/app/ministries/$ministryId/event-groups'
  | '/app/ministries/$ministryId/settings';

/** A Ministry page tab a Module contributes; the route puts them in order. */
export interface MinistryTab {
  to: MinistryTabPath;
  label: () => string;
  adminOnly?: boolean;
}

/** A step of the Ministry setup guide a Module contributes. */
export interface MinistryGuideStep {
  id: string;
  label: () => string;
}

export interface MinistryModuleRowProps {
  ministryId: string;
}

/** A Module's row in the Ministry's Módulos card, shown while the Module is on. */
export interface MinistryModuleRow {
  moduleId: string;
  /** shortcut: always on until Module toggles (#1300) supply the real value, like the menu's. */
  isOn: () => boolean;
  Row: ComponentType<MinistryModuleRowProps>;
}

export interface MinistryWorkspaceProps {
  ministryId: string;
  tabs: MinistryTab[];
  guideSteps: MinistryGuideStep[];
}
