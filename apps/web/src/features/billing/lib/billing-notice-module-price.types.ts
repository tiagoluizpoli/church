/** A paid Module's monthly price in a billing notice, in whole reais; null with none in effect. */
export interface BillingNoticeModulePrice {
  module: string;
  priceReais: number | null;
}
