import type { ReportsDraftProps } from '@/features/scheduling/hooks/use-report-draft.types';
/** Both fields as shown: the saved minutes, or what the person typed. */
export interface MinutesDraft {
  prepMinutes: string;
  wrapUpMinutes: string;
}

export type MinutesField = keyof MinutesDraft;

/** Which typed fields are refused before sending. */
export type MinutesRefusal = Partial<Record<MinutesField, string>>;

export interface MinistrySchedulingMinutesProps extends ReportsDraftProps {
  ministryId: string;
  /** The saved minutes, shown in every field the person hasn't typed in. */
  prepMinutes: number;
  wrapUpMinutes: number;
  canChange: boolean;
}

export interface EditMinutesInput {
  field: MinutesField;
  text: string;
}
