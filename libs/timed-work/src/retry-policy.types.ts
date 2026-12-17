export interface RetryPolicy {
  maxAttempts: number;
  backoffCapMinutes: number;
}

export interface HasExhaustedRetriesInput {
  attempts: number;
  policy: RetryPolicy;
}

export interface NextRetryAtInput {
  attempts: number;
  /** Only the cap: a timed job never runs out of attempts. */
  policy: Pick<RetryPolicy, 'backoffCapMinutes'>;
}
