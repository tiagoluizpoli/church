/** A Member Range in a billing notice, by the members it holds; `upTo` null for the last one. */
export interface BillingNoticeRange {
  from: number;
  upTo: number | null;
}
