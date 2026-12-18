import type { MinistryModuleRow } from '@/shared/components/ministry-sections.types';

export interface MinistrySettingsProps {
  ministryId: string;
  /** Each Module's row of the Módulos card; they come from the route. */
  modules: MinistryModuleRow[];
}

export interface SaveInput {
  name: string;
}
