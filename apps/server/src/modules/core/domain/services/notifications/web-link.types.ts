export interface WebLinkInput {
  baseUrl: string;
  /** Starts with `/`; may carry a query and a hash. */
  path: string;
  /** The Church the page is about; null for a page outside every Church, such as an invitation's. */
  churchId: string | null;
}
