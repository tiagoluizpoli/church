export interface OutboxRetryPolicy {
  maxAttempts: number;
  backoffCapMinutes: number;
}

export interface HasExhaustedRetriesInput {
  attempts: number;
  policy: OutboxRetryPolicy;
}

export interface NextRetryAtInput {
  attempts: number;
  /** Only the cap: a timed job never runs out of attempts. */
  policy: Pick<OutboxRetryPolicy, 'backoffCapMinutes'>;
}
