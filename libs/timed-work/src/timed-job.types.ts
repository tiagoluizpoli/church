/**
 * A repeating job of Timed work: it runs every `intervalMs`, counted from its
 * last success, and its row remembers that across restarts.
 *
 * Rules for writing one (repeated in docs/agents/backend.md):
 * - **Safe to run twice.** A run past its limit may still be working when the
 *   next one starts.
 * - **Small batches.** Ten minutes is the limit for every job. A job that can
 *   grow with the number of Churches works in small batches and leaves the
 *   rest for its next run.
 * - **Check again.** It reads the current state when it runs, and does nothing
 *   if it isn't needed.
 * - **Module state.** Timed work never checks it; the job does. A paid
 *   Module's job picks only Churches where its Module is on (under the Billing
 *   Lock, a job that only informs still runs, one that starts new work
 *   doesn't). Legal, retention and billing jobs never filter.
 */
export interface TimedJob {
  /** `<area>.<verb-object>`, such as `outbox.prune-sent`; unique, and a renamed job counts as new. */
  readonly name: string;
  /** Passed in by the wiring from platform configuration; a change applies on the next deploy. */
  readonly intervalMs: number;
  run(): Promise<void>;
}
