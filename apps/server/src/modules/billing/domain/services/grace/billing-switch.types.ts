import type { Instant } from '@lunalabs/time';

export interface ParseBillingSwitchInput {
  /** The raw `billing_switch` value; undefined when unset. */
  stored: unknown;
}

/** Whether billing is off, and when it last came back on (#1912). */
export interface BillingSwitch {
  /** While off, owing has no consequences. */
  isOff: boolean;
  /**
   * When the server last started with billing on after it was off: every late
   * Bill's Grace Period counts from there again. Null when it never was off.
   */
  backOnAt: Instant | null;
}
