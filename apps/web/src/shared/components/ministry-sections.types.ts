import type { ComponentType } from 'react';
import type {
  CallerAccess,
  MinistryScoped,
} from '@/shared/hooks/caller-access.types';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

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

export interface MayReadModuleRowInput {
  access: CallerAccess;
  record: MinistryScoped;
}

/** A Module's row in the Ministry's Módulos card, shown while the Module is on. */
export interface MinistryModuleRow {
  module: SwitchableModule;
  /** Whether the caller may read this Ministry's row; the Module knows its own permission. */
  mayRead: (input: MayReadModuleRowInput) => boolean;
  Row: ComponentType<MinistryModuleRowProps>;
}

export interface MinistryWorkspaceProps {
  ministryId: string;
  tabs: MinistryTab[];
  guideSteps: MinistryGuideStep[];
}
