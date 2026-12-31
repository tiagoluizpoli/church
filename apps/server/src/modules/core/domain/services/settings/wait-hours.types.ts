export interface ParseWaitHoursInput {
  /** The raw setting, untrusted; undefined when unset. */
  stored: unknown;
  defaultHours: number;
}

export interface WaitHours {
  waitHours: number;
  /** The operator's value is wrong, so this is the default. */
  isInvalid: boolean;
}
