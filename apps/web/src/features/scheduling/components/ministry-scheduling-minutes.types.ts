/** The two fields as typed; a draft exists only once the person changes one. */
export interface MinutesDraft {
  prepMinutes: string;
  wrapUpMinutes: string;
}

/** Which typed fields are refused before sending. */
export type MinutesRefusal = Partial<Record<keyof MinutesDraft, string>>;

export interface MinistrySchedulingMinutesProps {
  ministryId: string;
  /** The saved minutes, shown while there is no draft. */
  prepMinutes: number;
  wrapUpMinutes: number;
  canChange: boolean;
}

export interface EditMinutesInput {
  field: keyof MinutesDraft;
  text: string;
}
