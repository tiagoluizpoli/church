import { today } from '@lunalabs/time';
import { billMonthOf } from './bill-month';
import { reais } from './operator-waive';
import { printable } from './printable';
import type {
  AllRefusedOutcome,
  BillTarget,
  ChurchMonthTarget,
  InvoiceRequestFacts,
  InvoiceRequestOutcome,
  IOperatorInvoices,
  OperatorRequest,
  RefusedBillResult,
} from '@/modules/billing/domain/contracts/application/operator-invoices';
import type { OperatorInvoiceBill } from '@/modules/billing/domain/contracts/infrastructure/service-invoice.repository';
import type { StoredBillStatus } from '@/modules/billing/domain/services/bill/bill-standing.types';
import { INVOICE_TIME_ZONE } from '@/modules/billing/domain/services/invoice/invoice-content';
import type {
  ForgivenReason,
  OperatorInvoiceRefusal,
} from '@/modules/billing/domain/services/invoice/operator-invoice-refusal.types';
import { isValidUuid } from '@/modules/core/infrastructure/repositories/helpers';

export type InvoiceCommand = 'issue-invoice' | 'cancel-invoice';

export interface OperatorInvoicesInput extends OperatorRequest {
  invoices: IOperatorInvoices;
  command: InvoiceCommand;
  /** The Church's slug, with `month` as `yyyy-MM`; both unset with another way. */
  church?: string;
  month?: string;
  /** The Bill's id. With neither, every refused invoice. */
  bill?: string;
}

const NOTHING_CHANGED = 'Nothing changed.';
const RUN_AGAIN = `${NOTHING_CHANGED} Run it again with --confirm to ask for it.`;

/**
 * `operator issue-invoice` and `cancel-invoice`: a preview or a request is
 * printed (exit 0); a refusal is thrown (exit 1).
 */
export async function operatorInvoices({
  invoices,
  command,
  church,
  month,
  bill,
  ...request
}: OperatorInvoicesInput): Promise<void> {
  const target = targetOf({ church, month, bill });
  if (!target) {
    printAllRefused(await invoices.issueAllRefused(request));
    return;
  }
  const outcome =
    command === 'issue-invoice'
      ? await invoices.issue({ ...request, target })
      : await invoices.cancel({ ...request, target });
  if (outcome.kind === 'refused') {
    const { refusal } = outcome;
    throw new Error(
      refusal.kind === 'no-bill'
        ? `No Bill ${bill ?? `for ${month}`}.`
        : `${refusalText(refusal)} ${NOTHING_CHANGED}`,
    );
  }
  for (const line of answerLines({ command, outcome })) console.log(line);
}

type TargetFlags = Pick<OperatorInvoicesInput, 'church' | 'month' | 'bill'>;

function targetOf({
  church,
  month,
  bill,
}: TargetFlags): ChurchMonthTarget | BillTarget | null {
  if (bill !== undefined) {
    if (!isValidUuid(bill)) {
      throw new Error(`--bill must be a Bill id, not "${bill}".`);
    }
    return { billId: bill };
  }
  if (church === undefined || month === undefined) return null;
  return { churchSlug: church, month: billMonthOf(month) };
}

interface AnswerLinesInput {
  command: InvoiceCommand;
  outcome: Exclude<InvoiceRequestOutcome, { kind: 'refused' }>;
}

function answerLines({ command, outcome }: AnswerLinesInput): string[] {
  const { kind, facts } = outcome;
  const { bill, invoiceState } = facts;
  const { church, billId, status, forgivenReason, totalCentavos } = bill;
  const lines = [
    church
      ? `Church: ${printable(church.name)} (${church.slug}).`
      : 'Church: deleted.',
    `Bill ${billId}, ${monthOf(bill)}: ${reais(totalCentavos)}, ${statusText({ status, forgivenReason })}.`,
    `Invoice: ${invoiceState ?? 'none'}.`,
  ];
  if (command === 'issue-invoice') {
    return kind === 'preview'
      ? [...lines, 'A new invoice will be asked for.', RUN_AGAIN]
      : [
          ...lines,
          'Invoice asked for. The job sends it within about 10 minutes.',
        ];
  }
  const replacement =
    status === 'paid'
      ? ['No new invoice comes by itself: issue-invoice makes one.']
      : [];
  return kind === 'preview'
    ? [
        ...lines,
        'Its cancellation will be asked for.',
        ...replacement,
        RUN_AGAIN,
      ]
    : [
        ...lines,
        'Cancellation asked for. The job sends it within about 10 minutes; the city hall may deny it.',
        ...replacement,
      ];
}

function printAllRefused(outcome: AllRefusedOutcome): void {
  if (outcome.kind === 'refused') {
    throw new Error(`${refusalText(outcome.refusal)} ${NOTHING_CHANGED}`);
  }
  const { results } = outcome;
  if (results.length === 0) {
    console.log(`No refused invoice on a paid Bill. ${NOTHING_CHANGED}`);
    return;
  }
  for (const result of results) console.log(resultLine(result));
  const count = (kind: RefusedBillResult['outcome']['kind']) =>
    results.filter(({ outcome: { kind: found } }) => found === kind).length;
  const skipped = `${count('refused')} skipped`;
  const failed = count('failed');
  const previewed = count('preview');
  const total = `${results.length} refused`;
  console.log(
    previewed > 0
      ? `${total}: ${previewed} will be asked for, ${skipped}. ${RUN_AGAIN}`
      : `${total}: ${count('requested')} asked for, ${skipped}, ${failed} failed. The job sends them within about 10 minutes.`,
  );
  if (failed > 0) {
    throw new Error('Not every refused invoice was asked for. Run it again.');
  }
}

function resultLine({ billId, outcome }: RefusedBillResult): string {
  if (outcome.kind === 'failed') {
    return `Bill ${billId}: failed. ${outcome.cause}`;
  }
  if (outcome.kind === 'refused') {
    const why = `skipped. ${refusalText(outcome.refusal)}`;
    return outcome.facts
      ? `${billText(outcome.facts)}: ${why}`
      : `Bill ${billId}: ${why}`;
  }
  const done = outcome.kind === 'preview' ? 'will be asked for' : 'asked for';
  return `${billText(outcome.facts)}: ${done}.`;
}

function billText({ bill }: InvoiceRequestFacts): string {
  const { billId, church, totalCentavos, status, forgivenReason } = bill;
  const whose = church
    ? `${printable(church.name)} (${church.slug})`
    : `Bill ${billId} of a deleted Church`;
  return `${monthOf(bill)}, ${whose}, ${reais(totalCentavos)}, ${statusText({ status, forgivenReason })}`;
}

function monthOf({ month }: OperatorInvoiceBill): string {
  return month.slice(0, 'yyyy-MM'.length);
}

export interface StatusTextInput {
  status: StoredBillStatus;
  forgivenReason: ForgivenReason;
}

export function statusText({
  status,
  forgivenReason,
}: StatusTextInput): string {
  if (status === 'nothing-to-pay') return 'R$ 0';
  if (status !== 'forgiven') return status;
  return forgivenReason === 'waived' ? 'waived' : 'below the minimum';
}

function refusalText(refusal: OperatorInvoiceRefusal): string {
  switch (refusal.kind) {
    case 'no-provider':
      return 'This environment has no invoice provider (BILLING_PROVIDER=off).';
    case 'incomplete-tax-values':
      return `The invoice tax values are incomplete: ${refusal.problems.map(({ setting, why }) => `${setting} ${why}`).join('; ')}.`;
    case 'no-bill':
      return 'The Bill is gone.';
    case 'not-paid':
      return `The Bill is ${statusText(refusal)}.`;
    case 'live':
      return `The Bill already has a live invoice: ${refusal.state}.`;
    case 'other-provider':
      return `An earlier invoice of this Bill belongs to ${refusal.invoiceProvider}; the configured provider is ${refusal.configured}.`;
    case 'no-payer':
      return 'The Bill has no payer, so no invoice can be sent.';
    case 'no-invoice':
      return 'The Bill has no invoice.';
    case 'not-authorised':
      return `The Bill's invoice is ${refusal.state}; only an authorised one can be cancelled.`;
    case 'cancellation-asked':
      return `Its cancellation was already asked for on ${today({ instant: refusal.at, timeZone: INVOICE_TIME_ZONE })}.`;
    case 'cancellation-denied':
      return 'The city hall or Asaas denied its cancellation, so the invoice stays valid: take it to the accountant.';
  }
}
