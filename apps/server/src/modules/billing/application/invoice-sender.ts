import {
  addMinutes,
  compareInstants,
  type Instant,
  now,
  today,
} from '@lunalabs/time';
import type {
  ClaimedTryInput,
  ClaimedTryInRunInput,
  IInvoiceSender,
  InvoiceRunInput,
  InvoiceSenderDependencies,
  InvoiceTry,
  InvoiceTryInput,
  OlderInvoiceInput,
  SendInvoiceInput,
} from '../domain/contracts/application/invoice-sender';
import type {
  IssueInvoiceInput,
  ProviderInvoice,
} from '../domain/contracts/infrastructure/invoice-provider';
import { InvoiceAnswerPendingError } from '../domain/errors/invoice-answer-pending-error';
import { InvoiceProviderError } from '../domain/errors/invoice-provider-error';
import {
  adoptedInvoiceOf,
  isLiveAtProvider,
} from '../domain/services/invoice/invoice-answer';
import {
  INVOICE_TIME_ZONE,
  invoiceDescription,
  invoiceObservations,
  invoicePayerOf,
} from '../domain/services/invoice/invoice-content';
import { decideInvoiceSend } from '../domain/services/invoice/invoice-decision';
import {
  invoiceCustomerReference,
  serviceInvoiceReference,
} from '../domain/services/invoice/invoice-reference';

/** After a try with no answer, its invoice has this long to be listed. */
const RETRY_WAIT_MINUTES = 10;

/**
 * How long after taking a row a try may still create its invoice. Far below
 * the wait: a try that froze never creates one beside the next try's.
 */
const CREATE_WINDOW_MINUTES = 2;

/**
 * Sends each `waiting` row once, whatever crashes or runs twice (spec #1553,
 * section 5). `issue` is not idempotent, so a try commits that it began, looks
 * for an earlier try's invoice by our reference, and only then creates one.
 * No lock is held during a call.
 */
export class InvoiceSender implements IInvoiceSender {
  private readonly invoiceProvider: InvoiceSenderDependencies['invoiceProvider'];
  private readonly serviceInvoiceRepository: InvoiceSenderDependencies['serviceInvoiceRepository'];
  private readonly billingProfileRepository: InvoiceSenderDependencies['billingProfileRepository'];
  private readonly answerWriter: InvoiceSenderDependencies['answerWriter'];
  private readonly unitOfWork: InvoiceSenderDependencies['unitOfWork'];
  private readonly moduleNameOf: InvoiceSenderDependencies['moduleNameOf'];

  constructor({
    invoiceProvider,
    serviceInvoiceRepository,
    billingProfileRepository,
    answerWriter,
    unitOfWork,
    moduleNameOf,
  }: InvoiceSenderDependencies) {
    this.invoiceProvider = invoiceProvider;
    this.serviceInvoiceRepository = serviceInvoiceRepository;
    this.billingProfileRepository = billingProfileRepository;
    this.answerWriter = answerWriter;
    this.unitOfWork = unitOfWork;
    this.moduleNameOf = moduleNameOf;
  }

  async addDue({ run }: InvoiceRunInput): Promise<void> {
    if (!run.settings.isOn) return;
    const { opensOn, provider } = run.settings;
    await run.each({
      rows: await this.serviceInvoiceRepository.listBillsToInvoice({ opensOn }),
      nameOf: (billId) => `bill=${billId}`,
      handle: (billId) =>
        this.unitOfWork.run(async (tx) => {
          await this.serviceInvoiceRepository.lockBill({ billId, tx });
          await this.serviceInvoiceRepository.addForJob({
            billId,
            opensOn,
            provider,
            createdAt: now(),
            tx,
          });
        }),
    });
  }

  async sendWaiting({ run }: InvoiceRunInput): Promise<void> {
    const { provider } = this.invoiceProvider;
    await run.each({
      rows: await this.serviceInvoiceRepository.listWaiting({ provider }),
      nameOf: ({ id, billId }) => `bill=${billId} invoice=${id}`,
      handle: (row) => this.send({ row, run }),
    });
  }

  private async send({ row, run }: SendInvoiceInput): Promise<void> {
    const held = await this.take({ row, run });
    if (!held) return;
    if (await this.adoptEarlier({ held, run })) return;
    const { decision, bill, claimedAt } = held;
    if (!claimedAt) {
      // Wanted, and an earlier try may have made it: this try creates none.
      if (decision === 'send') throw new InvoiceAnswerPendingError(bill);
      return;
    }
    if (bill.status !== 'paid') {
      await this.removeUnpaid({ held, claimedAt });
      return;
    }
    if (decision !== 'send') return;
    if (await this.keepOlder({ held, claimedAt })) return;
    await this.create({ held, claimedAt, run });
  }

  /**
   * Under the Bill's lock: reads what the row needs and notes the try. Null
   * when there is nothing to ask the provider.
   */
  private take({ row, run }: SendInvoiceInput): Promise<InvoiceTry | null> {
    const { id, billId } = row;
    const { settings } = run;
    return this.unitOfWork.run(async (tx) => {
      const repository = this.serviceInvoiceRepository;
      await repository.lockBill({ billId, tx });
      const bill = await repository.findBill({ billId, tx });
      const tries = await repository.listOfBill({ billId, tx });
      const current = tries.find((candidate) => candidate.id === id);
      if (!bill || current?.state !== 'waiting') return null;
      const { origin, provider, triedAt } = current;
      const older = tries.filter((candidate) => candidate.id !== id);
      // Only its own provider can say how an older one stands: this one waits.
      if (older.some((other) => other.provider !== provider)) return null;

      const decision = decideInvoiceSend({ origin, bill, settings });
      if (decision === 'wait' && origin === 'operator') {
        run.needsTaxValues = true;
      }
      if (!triedAt && decision !== 'send') {
        // Never tried, so the provider has nothing of it.
        if (decision === 'never') {
          await repository.removeWaiting({ id, triedAt, tx });
        }
        return null;
      }
      const saved = bill.churchId
        ? await this.billingProfileRepository.find({
            churchId: bill.churchId,
            tx,
          })
        : null;
      const at = now();
      const isClaimed = await repository.claim({
        id,
        at,
        lastTriedBy: addMinutes({ instant: at, minutes: -RETRY_WAIT_MINUTES }),
        tx,
      });
      return {
        row: current,
        older,
        bill,
        profile: saved?.profile ?? null,
        decision,
        claimedAt: isClaimed ? at : null,
      };
    });
  }

  /** An earlier try's invoice, found by our reference; true when there is one. */
  private async adoptEarlier({ held, run }: InvoiceTryInput): Promise<boolean> {
    const { row } = held;
    const { id, billId } = row;
    const readAt = now();
    const invoices = await this.invoiceProvider.list({
      by: 'reference',
      reference: serviceInvoiceReference({ serviceInvoiceId: id }),
    });
    const invoice = adoptedInvoiceOf({ invoices });
    if (!invoice) return false;
    if (invoices.filter(isLiveAtProvider).length > 1) {
      run.twoLiveBillIds.add(billId);
    }
    await this.answerWriter.write({ row, invoice, readAt, run });
    return true;
  }

  /** Nothing was created and the Bill isn't paid: the row goes, if both still hold. */
  private removeUnpaid({ held, claimedAt }: ClaimedTryInput): Promise<void> {
    const { id, billId } = held.row;
    return this.unitOfWork.run(async (tx) => {
      await this.serviceInvoiceRepository.lockBill({ billId, tx });
      const bill = await this.serviceInvoiceRepository.findBill({ billId, tx });
      if (bill?.status === 'paid') return;
      await this.serviceInvoiceRepository.removeWaiting({
        id,
        triedAt: claimedAt,
        tx,
      });
    });
  }

  /**
   * Reads the Bill's older invoices again right before a replacement. One that
   * is live after all is kept and the replacement dropped; true when so.
   */
  private async keepOlder({
    held,
    claimedAt,
  }: ClaimedTryInput): Promise<boolean> {
    const { row, older } = held;
    const { id, billId } = row;
    for (const old of older) {
      const readAt = now();
      const invoice = await this.readOlder({ row: old });
      if (!invoice || !isLiveAtProvider(invoice)) continue;
      await this.unitOfWork.run(async (tx) => {
        await this.serviceInvoiceRepository.lockBill({ billId, tx });
        // First out, then in: a Bill has one live row at a time.
        const isRemoved = await this.serviceInvoiceRepository.removeWaiting({
          id,
          triedAt: claimedAt,
          tx,
        });
        const written =
          isRemoved &&
          (await this.answerWriter.writeLocked({
            row: old,
            invoice,
            readAt,
            tx,
          }));
        // Something changed meanwhile: undo both, and the next try reads again.
        if (!written) throw new InvoiceAnswerPendingError({ billId });
      });
      return true;
    }
    return false;
  }

  /**
   * As its provider has it now. One reference can have two invoices, so when
   * the one the row holds isn't live, or it holds none, all are looked at.
   */
  private async readOlder({
    row: { id, providerInvoiceId },
  }: OlderInvoiceInput): Promise<ProviderInvoice | null> {
    if (providerInvoiceId) {
      const own = await this.invoiceProvider.read({
        invoiceId: providerInvoiceId,
      });
      if (own && isLiveAtProvider(own)) return own;
    }
    const invoices = await this.invoiceProvider.list({
      by: 'reference',
      reference: serviceInvoiceReference({ serviceInvoiceId: id }),
    });
    return adoptedInvoiceOf({ invoices }) ?? null;
  }

  private async create({
    held,
    claimedAt,
    run,
  }: ClaimedTryInRunInput): Promise<void> {
    const { row } = held;
    const { id, billId } = row;
    const input = this.issueInputOf({ held, run });
    const readAt = now();
    if (this.isTooLate(claimedAt)) throw new InvoiceAnswerPendingError(row);
    let invoice: ProviderInvoice;
    try {
      invoice = await this.invoiceProvider.issue(input);
    } catch (error) {
      const isRefused =
        error instanceof InvoiceProviderError &&
        error.refusal === 'invalid-request';
      if (!isRefused) throw error;
      const isMarked = await this.unitOfWork.run((tx) =>
        this.serviceInvoiceRepository.refuseWaiting({
          id,
          triedAt: claimedAt,
          tx,
        }),
      );
      if (isMarked) run.refusedBillIds.add(billId);
      return;
    }
    await this.answerWriter.write({ row, invoice, readAt, run });
  }

  private isTooLate(claimedAt: Instant): boolean {
    const lastMoment = addMinutes({
      instant: claimedAt,
      minutes: CREATE_WINDOW_MINUTES,
    });
    return compareInstants({ left: now(), right: lastMoment }) >= 0;
  }

  private issueInputOf({ held, run }: InvoiceTryInput): IssueInvoiceInput {
    const { row, older, bill, profile } = held;
    const { billId, month, modules, payer: snapshot, totalCentavos } = bill;
    const { taxValues } = run.settings;
    if (!snapshot || !taxValues) {
      throw new Error(`Bill ${billId} has no payer or no tax values to send.`);
    }
    const known = older.findLast((old) => old.providerCustomerId !== null);
    return {
      reference: serviceInvoiceReference({ serviceInvoiceId: row.id }),
      customer: {
        reference: invoiceCustomerReference({ billId }),
        customerId: known?.providerCustomerId ?? null,
        payer: invoicePayerOf({
          snapshot,
          profile,
          origin: row.origin,
          isReplacement: older.length > 0,
        }),
      },
      amountCentavos: totalCentavos,
      issueOn: today({ instant: now(), timeZone: INVOICE_TIME_ZONE }),
      description: invoiceDescription({
        month,
        moduleNames: modules.map(this.moduleNameOf),
      }),
      observations: invoiceObservations({ month }),
      taxValues,
    };
  }
}
