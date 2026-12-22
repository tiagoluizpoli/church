/**
 * A reply copied from an example in Asaas's documentation. Nobody can record
 * real replies without the account, so these stand in until ticket 11 (#1795)
 * replaces them with sandbox recordings and fixes whatever differs.
 */
export interface DocReply {
  /** The documentation pages the example is on. */
  pages: string[];
  status: number;
  body: Record<string, unknown>;
}
