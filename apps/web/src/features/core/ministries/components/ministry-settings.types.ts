import type { MinistryModuleRow } from '@/shared/components/ministry-sections.types';

export interface MinistrySettingsProps {
  ministryId: string;
  /** The rows of the Módulos card the caller may read; they come from the route. */
  modules: MinistryModuleRow[];
}

export interface SaveInput {
  name: string;
}
