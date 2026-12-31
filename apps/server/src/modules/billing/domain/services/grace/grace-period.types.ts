export interface ParseGracePeriodInput {
  /** The raw `billing_grace_period_days` value; undefined when unset. */
  stored: unknown;
}

export interface GracePeriod {
  graceDays: number;
  /** Missing or out of bounds: the default is used and an error is logged. */
  isInvalid: boolean;
}
