import type {
  DecideInvoiceSendInput,
  InvoiceSendDecision,
} from './invoice-decision.types';
import { qualifiesForInvoice } from './qualifying-bill';

/**
 * Whether a waiting row may be created at the provider (spec #1553, section
 * 5). An operator's asks for a paid Bill above R$ 0, with or without a start
 * date; the job's asks the whole rule again, since the date may have changed.
 */
export function decideInvoiceSend({
  origin,
  bill,
  settings,
}: DecideInvoiceSendInput): InvoiceSendDecision {
  const { status, totalCentavos } = bill;
  const { opensOn, startDateProblem, taxValues } = settings;
  if (status !== 'paid' || totalCentavos <= 0) return 'never';
  if (origin === 'job') {
    if (startDateProblem) return 'wait';
    if (!opensOn || !qualifiesForInvoice({ ...bill, opensOn })) return 'never';
  }
  return taxValues ? 'send' : 'wait';
}
