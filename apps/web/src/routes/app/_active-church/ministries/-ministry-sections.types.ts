import type {
  MinistryModuleEntry,
  MinistrySettingsEntry,
} from '@/shared/components/ministry-sections.types';

export interface MinistryInput {
  ministryId: string;
}

export interface MinistryGuideInput {
  /** False for a Ministry that stopped serving Scheduling, and while the Church has it off. */
  showsScheduling: boolean;
}

export interface MinistryTabsInput {
  /** Whether a Module has settings for the caller. */
  hasModules: boolean;
}

export interface MinistryPlaces {
  general: MinistrySettingsEntry | null;
  modules: MinistryModuleEntry[];
}
