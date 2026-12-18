export interface UseMinistrySchedulingInput {
  ministryId: string;
}

export interface SaveServingInput {
  serving: boolean;
}

/** Only the minutes the person changed. */
export interface SaveMinutesInput {
  prepMinutes?: number;
  wrapUpMinutes?: number;
}
