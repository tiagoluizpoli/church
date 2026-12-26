export interface ParseRetentionSettingInput {
  /** The raw `runtime_configuration` value; undefined when unset. */
  stored: unknown;
}

/** The period in whole months, and whether the stored one could not be used. */
export interface RetentionPeriod {
  months: number;
  isInvalid: boolean;
}

/** Whether the job is paused, and whether the stored value could not be read. */
export interface RetentionPause {
  paused: boolean;
  isUnreadable: boolean;
}
