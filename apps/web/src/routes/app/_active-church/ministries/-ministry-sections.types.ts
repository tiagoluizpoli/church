export interface MinistryGuideInput {
  /** False for a Ministry that stopped serving Scheduling, and while the Church has it off. */
  showsScheduling: boolean;
}

export interface MinistryTabsInput extends MinistryGuideInput {
  /** Whether the Módulos card has a row for the caller. */
  showsModules: boolean;
}

export interface ShownMinistryModulesInput {
  ministryId: string;
}
