import type {
  IInvoiceAnswerWriter,
  InvoiceAnswerWriterDependencies,
  WriteInvoiceAnswerInput,
  WriteLockedAnswerInput,
  WrittenInvoiceAnswer,
} from '../domain/contracts/application/invoice-answer-writer';
import {
  isLiveRow,
  rowAfterAnswer,
} from '../domain/services/invoice/invoice-answer';

/**
 * Writes a provider's answer under the Bill's lock, over the row as it stands
 * then: a cancellation the operator asked for during the call is kept.
 */
export class InvoiceAnswerWriter implements IInvoiceAnswerWriter {
  private readonly serviceInvoiceRepository: InvoiceAnswerWriterDependencies['serviceInvoiceRepository'];
  private readonly unitOfWork: InvoiceAnswerWriterDependencies['unitOfWork'];

  constructor({
    serviceInvoiceRepository,
    unitOfWork,
  }: InvoiceAnswerWriterDependencies) {
    this.serviceInvoiceRepository = serviceInvoiceRepository;
    this.unitOfWork = unitOfWork;
  }

  async write({
    run,
    ...answer
  }: WriteInvoiceAnswerInput): Promise<WrittenInvoiceAnswer | null> {
    const { billId } = answer.row;
    const written = await this.unitOfWork.run(async (tx) => {
      const isLocked = await this.serviceInvoiceRepository.lockBill({
        billId,
        tx,
      });
      return isLocked ? await this.writeLocked({ ...answer, tx }) : null;
    });
    const isNewlyRefused =
      written?.after.state === 'refused' && written.before.state !== 'refused';
    if (isNewlyRefused) run.refusedBillIds.add(billId);
    return written;
  }

  async writeLocked({
    row: { id, billId },
    own,
    invoice,
    readAt,
    tx,
  }: WriteLockedAnswerInput): Promise<WrittenInvoiceAnswer | null> {
    const rows = await this.serviceInvoiceRepository.listOfBill({ billId, tx });
    const before = rows.find((row) => row.id === id);
    if (!before) return null;
    const after = rowAfterAnswer({ row: before, own, invoice, readAt });
    if (!after) return null;
    const hasOtherLive = rows.some((row) => row.id !== id && isLiveRow(row));
    // One live row per Bill: the sender or the daily check settles which.
    if (isLiveRow(after) && hasOtherLive) return null;
    const isSaved = await this.serviceInvoiceRepository.saveState({
      id,
      next: after,
      tx,
    });
    return isSaved ? { before, after } : null;
  }
}
