/**
 * 24 hours: an invoice open that long goes from the 10-minute job to the daily
 * one, and one not authorised that long after its row was made is late, both in
 * the Platform Operator's report and on Faturamento.
 */
export const INVOICE_LATE_MINUTES = 24 * 60;
