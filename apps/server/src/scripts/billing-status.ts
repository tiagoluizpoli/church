import { type Instant, today, toTimeOfDay } from '@lunalabs/time';
import { statusText } from './operator-invoices';
import { reais } from './operator-waive';
import { printable } from './printable';
import {
  BILLING_STATES,
  type ChurchBillingStatus,
  type ChurchModuleStanding,
  type IBillingStatusReader,
} from '@/modules/billing/domain/contracts/application/billing-status-reader';
import { INVOICE_TIME_ZONE } from '@/modules/billing/domain/services/invoice/invoice-content';
import type { InvoiceSettings } from '@/modules/billing/domain/services/invoice/invoice-settings.types';
import type { MemberRange } from '@/modules/billing/domain/services/pricing/member-range.types';
import type { InvoiceReviewLine } from '@/modules/billing/domain/services/report/invoice-review.types';
import type { ReviewLine } from '@/modules/billing/domain/services/report/review.types';

const HEADERS = [
  'Church',
  'State',
  'Overdue',
  'Lock',
  'Courtesy',
  'Modules',
  'Members, Range',
  'Near',
  'Review',
];

interface InstantCellInput {
  instant: Instant;
  timeZone: string;
}

/** The instant on the Church's wall clock. */
function localTime({ instant, timeZone }: InstantCellInput): string {
  const day = today({ instant, timeZone });
  const time = toTimeOfDay({ instant, timeZone });
  return `${day} ${time}`;
}

function moduleCell(standing: ChurchModuleStanding): string {
  const { module } = standing;
  if (standing.state === 'trial') {
    return `${module}: Trial until ${standing.day}`;
  }
  if (standing.state === 'turning-off') {
    return `${module}: turning off on ${standing.day}`;
  }
  return `${module}: ${standing.state}`;
}

function rangeText({ from, upTo }: MemberRange): string {
  return upTo === null ? `over ${from - 1}` : `${from}–${upTo}`;
}

function reviewText(line: ReviewLine): string {
  const month = line.month.slice(0, 'yyyy-MM'.length);
  const amount = reais(line.amountCentavos);
  if (line.kind === 'partial-refund') {
    return `${month} partial refund ${amount} on ${line.refundedOn}`;
  }
  const what =
    line.kind === 'paid-twice' ? 'paid twice' : 'paid after a Waiver';
  return `${month} ${what}, ${amount} to refund`;
}

function invoiceText(line: InvoiceReviewLine): string {
  const invoice = `${line.month.slice(0, 'yyyy-MM'.length)} invoice`;
  if (line.kind !== 'valid') {
    if (line.kind === 'refused') return `${invoice} refused`;
    const { createdAt: instant } = line;
    return `${invoice} late, since ${today({ instant, timeZone: INVOICE_TIME_ZONE })}`;
  }
  const { cancellation, status } = line;
  const bill = status === 'paid' ? '' : `, Bill ${statusText(line)}`;
  if (cancellation === 'denied') return `${invoice} cancellation denied${bill}`;
  const asked = cancellation === 'asked' ? ', cancellation asked' : '';
  return `${invoice} valid${bill}${asked}`;
}

/** Whether invoices are on, from which day, and each value to fix. */
function invoiceSettingsText(settings: InvoiceSettings): string {
  const { provider, opensOn, startDateProblem, taxValueProblems } = settings;
  const why = !provider
    ? ', no invoice provider: see BILLING_PROVIDER'
    : startDateProblem
      ? `, ${startDateProblem.setting} ${startDateProblem.why}`
      : opensOn
        ? ''
        : ', no start date';
  const state = settings.isOn ? `on from ${opensOn}` : `off${why}`;
  const problems = taxValueProblems.map(
    (found) => `${found.setting} ${found.why}`,
  );
  return problems.length === 0
    ? `Invoices: ${state}`
    : `Invoices: ${state}; missing a value: ${problems.join('; ')}`;
}

function cellsOf(status: ChurchBillingStatus): string[] {
  const { name, slug, timeZone, state, overdue, lock, courtesy } = status;
  const {
    modules,
    members,
    memberRange,
    isNearBoundary,
    review,
    invoiceReview,
  } = status;
  const lockCell = !lock
    ? ''
    : lock.kind === 'locked'
      ? `locked since ${localTime({ instant: lock.since, timeZone })}`
      : `waiting until ${localTime({ instant: lock.until, timeZone })}`;
  return [
    `${printable(name)} (${slug})`,
    state,
    overdue
      ? `${overdue.count}, ${reais(overdue.totalCentavos)}, ${overdue.days} ${overdue.days === 1 ? 'day' : 'days'}`
      : '',
    lockCell,
    !courtesy ? '' : courtesy.until ? `until ${courtesy.until}` : 'open',
    modules.map(moduleCell).join(', '),
    memberRange ? `${members}, ${rangeText(memberRange)}` : '',
    isNearBoundary ? '⚑' : '',
    [...review.map(reviewText), ...invoiceReview.map(invoiceText)].join('; '),
  ];
}

function footerOf(statuses: ChurchBillingStatus[]): string {
  const counts = BILLING_STATES.map((state) => {
    const count = statuses.filter((status) => status.state === state).length;
    return `${state} ${count}`;
  }).join(', ');
  const total = statuses.reduce(
    (sum, { overdue }) => sum + (overdue?.totalCentavos ?? 0),
    0,
  );
  return `${counts}; overdue total ${reais(total)}`;
}

export interface BillingStatusCommandInput {
  reader: IBillingStatusReader;
}

/** `operator billing-status`: the table and its footer, as lines. */
export async function billingStatusCommand({
  reader,
}: BillingStatusCommandInput): Promise<string[]> {
  const report = await reader.read();
  const { churches: statuses, deletedChurchRefunds } = report;
  const rows = [HEADERS, ...statuses.map(cellsOf)];
  const widths = HEADERS.map((_, column) =>
    Math.max(...rows.map((row) => row[column]?.length ?? 0)),
  );
  const table = rows.map((row) =>
    row
      .map((cell, column) => cell.padEnd(widths[column] ?? 0))
      .join(' | ')
      .trimEnd(),
  );
  // Apart and after the footer: no Church, so in no Church's totals.
  const refunds =
    deletedChurchRefunds.length === 0
      ? []
      : [
          'To refund on Bills of deleted Churches:',
          ...deletedChurchRefunds.map(
            ({ billId, line }) => `Bill ${billId}: ${reviewText(line)}`,
          ),
        ];
  const { deletedChurchInvoices, invoiceSettings } = report;
  const invoices =
    deletedChurchInvoices.length === 0
      ? []
      : [
          'Invoices to look at on Bills of deleted Churches:',
          ...deletedChurchInvoices.map(
            ({ billId, line }) => `Bill ${billId}: ${invoiceText(line)}`,
          ),
        ];
  return [
    ...table,
    footerOf(statuses),
    invoiceSettingsText(invoiceSettings),
    ...refunds,
    ...invoices,
  ];
}
