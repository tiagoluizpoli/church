/**
 * A repeating job of Timed work: it runs every `intervalMs`, counted from its
 * last success, and its row remembers that across restarts.
 *
 * Rules for writing one:
 * - **Safe to run twice.** A run past its limit may still be working when the
 *   next one starts.
 * - **Small batches.** Every job has the same run limit. A job that can grow
 *   with the number of tenants works in small batches and leaves the rest for
 *   its next run.
 * - **Check again.** It reads the current state when it runs, and does nothing
 *   if it isn't needed.
 * - **Feature switches.** Timed work never checks whether a feature is
 *   switched off for a tenant; the job does, as the app's own guide says.
 */
export interface TimedJob {
  /** `<area>.<verb-object>`, such as `outbox.prune-sent`; unique, and a renamed job counts as new. */
  readonly name: string;
  /** Passed in by the wiring from platform configuration; a change applies on the next deploy. */
  readonly intervalMs: number;
  run(): Promise<void>;
}
