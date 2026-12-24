import { addCalendarDays, addMinutes, now, today } from '@lunalabs/time';
import type {
  FollowInvoiceInput,
  FollowOpenInvoicesInput,
  IInvoiceFollower,
  InvoiceFollowerDependencies,
  ListedInvoicesInput,
  WriteListedInvoicesInput,
} from '../domain/contracts/application/invoice-follower';
import type { InvoiceRunInput } from '../domain/contracts/application/invoice-sender';
import {
  isLiveAtProvider,
  isNewAnswer,
} from '../domain/services/invoice/invoice-answer';
import { INVOICE_TIME_ZONE } from '../domain/services/invoice/invoice-content';
import { INVOICE_LATE_MINUTES } from '../domain/services/invoice/invoice-late';
import { serviceInvoiceIdOf } from '../domain/services/invoice/invoice-reference';

export class InvoiceFollower implements IInvoiceFollower {
  private readonly invoiceProvider: InvoiceFollowerDependencies['invoiceProvider'];
  private readonly serviceInvoiceRepository: InvoiceFollowerDependencies['serviceInvoiceRepository'];
  private readonly answerWriter: InvoiceFollowerDependencies['answerWriter'];
  private readonly listedDays: number;

  constructor({
    invoiceProvider,
    serviceInvoiceRepository,
    answerWriter,
    listedDays,
  }: InvoiceFollowerDependencies) {
    this.invoiceProvider = invoiceProvider;
    this.serviceInvoiceRepository = serviceInvoiceRepository;
    this.answerWriter = answerWriter;
    this.listedDays = listedDays;
  }

  async followOpen({ run, side }: FollowOpenInvoicesInput): Promise<void> {
    const { provider } = this.invoiceProvider;
    await run.each({
      rows: await this.serviceInvoiceRepository.listOpen({
        provider,
        boundary: addMinutes({
          instant: run.startedAt,
          minutes: -INVOICE_LATE_MINUTES,
        }),
        side,
      }),
      nameOf: ({ id, billId }) => `bill=${billId} invoice=${id}`,
      handle: (row) => this.follow({ row, run }),
    });
  }

  async checkListed({ run }: InvoiceRunInput): Promise<void> {
    const { provider } = this.invoiceProvider;
    const repository = this.serviceInvoiceRepository;
    // Off, and nothing ever sent: the provider has nothing of ours.
    if (!run.settings.isOn && !(await repository.hasAny({ provider }))) return;
    await run.each({
      rows: [provider],
      nameOf: () => 'list',
      handle: async () => {
        const readAt = now();
        const day = today({ instant: readAt, timeZone: INVOICE_TIME_ZONE });
        const invoices = await this.invoiceProvider.list({
          by: 'day',
          issuedSince: addCalendarDays({ day, days: -this.listedDays }),
        });
        const ours = invoices.flatMap((invoice) => {
          const id = serviceInvoiceIdOf(invoice);
          return id === undefined ? [] : [{ id, invoice }];
        });
        // Read after the list: a row written meanwhile is known.
        const ids = ours.map(({ id }) => id);
        const rows = await repository.findMany({ provider, ids });
        const rowOf = new Map(rows.map((row) => [row.id, row]));
        const listed = ours.map(({ id, invoice }) => ({
          invoice,
          row: rowOf.get(id),
        }));
        await this.writeListed({ listed, readAt, run });
        await this.noteUnexpected({ listed, run });
      },
    });
  }

  /** What the list says that our rows don't. */
  private async writeListed({
    listed,
    readAt,
    run,
  }: WriteListedInvoicesInput): Promise<void> {
    await run.each({
      rows: listed,
      nameOf: ({ row }) => `bill=${row?.billId} invoice=${row?.id}`,
      handle: async ({ row, invoice }) => {
        if (!row || !isNewAnswer({ row, invoice, readAt })) return;
        await this.answerWriter.write({ row, invoice, readAt, run });
      },
    });
  }

  /** Live ones no row holds, and Bills with two: only a person can settle them. */
  private async noteUnexpected({
    listed,
    run,
  }: ListedInvoicesInput): Promise<void> {
    const liveIdsOf = new Map<string, Set<string>>();
    for (const { row, invoice } of listed) {
      if (!isLiveAtProvider(invoice)) continue;
      if (!row) {
        run.unknownReferences.add(invoice.reference);
        continue;
      }
      const liveIds = liveIdsOf.get(row.billId) ?? new Set();
      liveIdsOf.set(row.billId, liveIds.add(invoice.invoiceId));
    }
    const held = await this.serviceInvoiceRepository.listLiveOfBills({
      billIds: [...liveIdsOf.keys()],
    });
    const listedIds = new Set(listed.map(({ invoice }) => invoice.invoiceId));
    for (const { billId, providerInvoiceId } of held) {
      // One the list has is counted above, by what the list says of it.
      if (!providerInvoiceId || listedIds.has(providerInvoiceId)) continue;
      liveIdsOf.get(billId)?.add(providerInvoiceId);
    }
    for (const [billId, liveIds] of liveIdsOf) {
      if (liveIds.size > 1) run.twoLiveBillIds.add(billId);
    }
    for (const { row, invoice } of listed) {
      // Our row holds another one, no longer live: nobody follows this one.
      const isUnheld =
        row?.providerInvoiceId && row.providerInvoiceId !== invoice.invoiceId;
      if (!isUnheld || !isLiveAtProvider(invoice)) continue;
      if (run.twoLiveBillIds.has(row.billId)) continue;
      run.unknownReferences.add(invoice.reference);
    }
  }

  private async follow({ row, run }: FollowInvoiceInput): Promise<void> {
    const { providerInvoiceId: invoiceId } = row;
    if (!invoiceId) return;
    const readAt = now();
    const invoice = await this.invoiceProvider.read({ invoiceId });
    // Unknown to its provider: the row stays, and the daily report lists it.
    if (!invoice) return;
    const written = await this.answerWriter.write({
      row,
      invoice,
      readAt,
      run,
    });
    // The provider cancels only a valid one, so ask on a read that says so.
    if (!written || invoice.state !== 'authorised') return;
    const { cancelRequestedAt, cancelDeniedAt } = written.after;
    if (!cancelRequestedAt || cancelDeniedAt) return;
    const askedAt = now();
    const cancelling = await this.invoiceProvider.cancel({ invoiceId });
    await this.answerWriter.write({
      row,
      invoice: cancelling,
      readAt: askedAt,
      run,
    });
  }
}
