export interface RetentionPeriodInput {
  months: number;
}

export interface RetentionDayInput {
  day: string;
}

/** A Module's own words that speak of its data. */
export interface RetentionTexts {
  turnOffRetention: (input: RetentionPeriodInput) => string;
  offKept: (input: RetentionPeriodInput) => string;
  offTold: (input: RetentionDayInput) => string;
  offToldRefused: (input: RetentionDayInput) => string;
  offDeleted: (input: RetentionDayInput) => string;
}
