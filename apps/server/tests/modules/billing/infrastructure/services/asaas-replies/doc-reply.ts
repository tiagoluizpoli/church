/**
 * A reply of Asaas's: recorded from the sandbox (ticket 11, #1795), with
 * invented ids, links and account data in place of the real ones. The Pix
 * Automático ones and a finished refund are still the documentation's
 * examples: the first until ticket 12 (#1796).
 */
export interface DocReply {
  /** The documentation pages that describe it. */
  pages: string[];
  status: number;
  /** Null when Asaas answers an empty body. */
  body: Record<string, unknown> | null;
}
