export interface MinistrySettingsProps {
  ministryId: string;
  /** False while the Ministry doesn't use Scheduling, or the Church has it off. */
  hasSchedules: boolean;
}

export interface SaveInput {
  name: string;
}
