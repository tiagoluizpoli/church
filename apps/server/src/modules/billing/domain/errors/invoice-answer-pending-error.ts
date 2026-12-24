export interface InvoiceAnswerPendingErrorInput {
  billId: string;
}

/**
 * An earlier try's answer never came, and the provider doesn't list its
 * invoice yet. Nothing is created until the wait is over; the run fails, so
 * Timed work keeps counting the failures.
 */
export class InvoiceAnswerPendingError extends Error {
  constructor({ billId }: InvoiceAnswerPendingErrorInput) {
    super(`Bill ${billId} waits for the answer to its last invoice try.`);
    this.name = 'InvoiceAnswerPendingError';
  }
}
