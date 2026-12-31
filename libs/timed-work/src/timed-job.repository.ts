/** A job's row: when it last succeeded, and how it is failing if it is. */
export interface TimedJobState {
  name: string;
  lastSuccessAt: Date | null;
  retryAt: Date | null;
  claimedAt: Date | null;
  attempts: number;
  lastError: string | null;
}

export interface FindTimedJobsInput {
  names: string[];
}

export interface ClaimTimedJobInput {
  name: string;
  now: Date;
  /** A last success at or before this is a full interval ago. */
  successBefore: Date;
  /** A claim at or before this is a lost run, past the run limit. */
  staleBefore: Date;
  /** Recorded as `lastError` when a lost run is claimed again. */
  lostRunError: string;
}

/** The claim a run holds; its finish writes only while the row still has it. */
export interface TimedJobClaim {
  claimedAt: Date;
  /** Failures in a row, a lost run included. */
  attempts: number;
  /** This claim took a lost run and counted it as the `attempts`th failure. */
  lostRun: boolean;
}

export interface RecordTimedJobSuccessInput {
  name: string;
  claimedAt: Date;
  at: Date;
}

export interface RecordTimedJobFailureInput {
  name: string;
  claimedAt: Date;
  attempts: number;
  retryAt: Date;
  /** The error's name, never its message. */
  lastError: string;
}

/** Timed work's storage, implemented by the app over its own table. */
export interface TimedJobRepository {
  findByNames(input: FindTimedJobsInput): Promise<TimedJobState[]>;
  /**
   * One atomic statement that creates a missing row and claims it if it is
   * due: never claimed or the claim is stale, and its retry time passed, or
   * with no retry time its last success is `successBefore` or older (or
   * missing). Reclaiming a stale claim counts one failure. Null when not won.
   */
  claim(input: ClaimTimedJobInput): Promise<TimedJobClaim | null>;
  /** Clears the claim, the count, the retry time and the error, if the row still has this claim. */
  recordSuccess(input: RecordTimedJobSuccessInput): Promise<void>;
  /**
   * Clears the claim and keeps the failure, if the row still has this claim.
   * False when a newer run holds the row and nothing was written.
   */
  recordFailure(input: RecordTimedJobFailureInput): Promise<boolean>;
}
