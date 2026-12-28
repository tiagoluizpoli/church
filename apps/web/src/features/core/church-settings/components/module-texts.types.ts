export interface RetentionPeriodInput {
  months: number;
}

export interface RetentionDayInput {
  day: string;
}

/** A Module's own words that speak of its data. */
export interface RetentionTexts {
  turnOffRetention: (input: RetentionPeriodInput) => string;
  offKept: (input: RetentionDayInput) => string;
  offKeptRefused: (input: RetentionDayInput) => string;
  offTold: (input: RetentionDayInput) => string;
  offToldRefused: (input: RetentionDayInput) => string;
  offDeleted: (input: RetentionDayInput) => string;
}

/** A Module's own words for the first of Início's setup steps still left. */
export interface NextStepTexts {
  nextMinistries: () => string;
  nextSectorsAndRoles: () => string;
  nextCycle: () => string;
}
