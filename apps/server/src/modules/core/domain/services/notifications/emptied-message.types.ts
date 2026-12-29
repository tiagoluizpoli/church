import type { Instant } from '@lunalabs/time';

export interface EmptiedPayloadInput {
  /** The stored payload, whatever kind shaped it. */
  payload: unknown;
  /** When it was emptied: the mark that keeps the row from ever being sent. */
  at: Instant;
}

export interface FailureKindInput {
  lastError: string;
}

export interface KeptStringsInput {
  value: unknown;
  keys: readonly string[];
}
