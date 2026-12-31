import { now } from '@lunalabs/time';
import type {
  AllRefusedOutcome,
  BillIdOfInput,
  BillRequest,
  InvoiceReadiness,
  InvoiceRequest,
  InvoiceRequestFacts,
  InvoiceRequestOutcome,
  IOperatorInvoices,
  LockedBill,
  LockedBillInput,
  OperatorInvoicesDependencies,
  OperatorRequest,
  RefusedBillResult,
} from '../domain/contracts/application/operator-invoices';
import {
  cancelRefusalOf,
  issueRefusalOf,
} from '../domain/services/invoice/operator-invoice-refusal';
import type { ChurchSlug } from '@/modules/core/domain/entities/church';

const MONTH_LENGTH = 'yyyy-MM'.length;

/**
 * The Platform Operator's invoice commands (spec #1553, section 10). They only
 * record a request, so the issuing job stays the one sender. Each Bill is its
 * own transaction: the Bill's lock first, as the jobs take it, then everything
 * is read again, then the change and its Operator Action.
 */
export class OperatorInvoices implements IOperatorInvoices {
  private readonly invoiceSettings: OperatorInvoicesDependencies['invoiceSettings'];
  private readonly churchRepository: OperatorInvoicesDependencies['churchRepository'];
  private readonly billRepository: OperatorInvoicesDependencies['billRepository'];
  private readonly serviceInvoiceRepository: OperatorInvoicesDependencies['serviceInvoiceRepository'];
  private readonly operatorActions: OperatorInvoicesDependencies['operatorActions'];
  private readonly unitOfWork: OperatorInvoicesDependencies['unitOfWork'];

  constructor({
    invoiceSettings,
    churchRepository,
    billRepository,
    serviceInvoiceRepository,
    operatorActions,
    unitOfWork,
  }: OperatorInvoicesDependencies) {
    this.invoiceSettings = invoiceSettings;
    this.churchRepository = churchRepository;
    this.billRepository = billRepository;
    this.serviceInvoiceRepository = serviceInvoiceRepository;
    this.operatorActions = operatorActions;
    this.unitOfWork = unitOfWork;
  }

  async issue({
    target,
    ...request
  }: InvoiceRequest): Promise<InvoiceRequestOutcome> {
    const readiness = await this.readiness();
    const { refusal } = readiness;
    if (refusal) return { kind: 'refused', refusal, facts: null };
    const billId = await this.billIdOf({ target });
    if (!billId) return noBill();
    const { configured } = readiness;
    return await this.issueOne({ ...request, billId, configured });
  }

  async issueAllRefused(request: OperatorRequest): Promise<AllRefusedOutcome> {
    const readiness = await this.readiness();
    const { refusal } = readiness;
    if (refusal) return { kind: 'refused', refusal };
    const { configured } = readiness;
    const billIds = await this.serviceInvoiceRepository.listRefusedBills();
    const results: RefusedBillResult[] = [];
    for (const billId of billIds) {
      try {
        const outcome = await this.issueOne({ ...request, billId, configured });
        results.push({ billId, outcome });
      } catch (error) {
        const cause = error instanceof Error ? error.message : String(error);
        results.push({ billId, outcome: { kind: 'failed', cause } });
      }
    }
    return { kind: 'asked', results };
  }

  async cancel({
    target,
    ...request
  }: InvoiceRequest): Promise<InvoiceRequestOutcome> {
    const readiness = await this.readiness();
    const { refusal } = readiness;
    if (refusal) return { kind: 'refused', refusal, facts: null };
    const billId = await this.billIdOf({ target });
    if (!billId) return noBill();
    const { configured } = readiness;
    return await this.cancelOne({ ...request, billId, configured });
  }

  /** Both commands need a provider and every tax value; neither needs the start date. */
  private async readiness(): Promise<InvoiceReadiness> {
    const settings = await this.invoiceSettings.read({});
    const { provider, taxValues, taxValueProblems: problems } = settings;
    if (!provider) return { refusal: { kind: 'no-provider' } };
    if (!taxValues) {
      return { refusal: { kind: 'incomplete-tax-values', problems } };
    }
    return { configured: provider, refusal: null };
  }

  private async billIdOf({ target }: BillIdOfInput): Promise<string | null> {
    if ('billId' in target) return target.billId;
    const { churchSlug, month } = target;
    // The operator's text: the lookup refuses a slug no Church has.
    const slug = churchSlug as ChurchSlug;
    const { id: churchId } = await this.churchRepository.getBySlug({ slug });
    const bill = await this.billRepository.findChurchBillOfMonth({
      churchId,
      month,
    });
    return bill?.id ?? null;
  }

  private async issueOne({
    billId,
    configured,
    operatorId,
    reason,
    confirm,
  }: BillRequest): Promise<InvoiceRequestOutcome> {
    return await this.unitOfWork.run(async (tx) => {
      const locked = await this.lock({ billId, tx });
      if (!locked) return noBill();
      const { bill, invoice } = locked;
      const facts = factsOf(locked);
      const tries = await this.serviceInvoiceRepository.listOfBill({
        billId,
        tx,
      });
      const refusal = issueRefusalOf({ bill, invoice, tries, configured });
      if (refusal) return { kind: 'refused', refusal, facts };
      if (!confirm) return { kind: 'preview', facts };
      // Read under the lock, so it is later than anything the Bill holds.
      const at = now();
      const invoiceId = await this.serviceInvoiceRepository.addForOperator({
        billId,
        provider: configured,
        createdAt: at,
        tx,
      });
      await this.operatorActions.record({
        at,
        operatorId,
        church: bill.church,
        kind: 'invoice_requested',
        reason,
        before: { ...recordedBill(facts), invoice: invoice?.state ?? 'none' },
        after: { invoiceId, invoice: 'waiting' },
        tx,
      });
      return { kind: 'requested', facts };
    });
  }

  private async cancelOne({
    billId,
    configured,
    operatorId,
    reason,
    confirm,
  }: BillRequest): Promise<InvoiceRequestOutcome> {
    return await this.unitOfWork.run(async (tx) => {
      const locked = await this.lock({ billId, tx });
      if (!locked) return noBill();
      const { bill, invoice } = locked;
      const facts = factsOf(locked);
      const refusal = cancelRefusalOf({ invoice, configured });
      if (refusal) return { kind: 'refused', refusal, facts };
      if (!invoice) return noBill();
      if (!confirm) return { kind: 'preview', facts };
      // Read under the lock: a payment learnt while waiting for it is older
      // than this request, so the job doesn't replace the invoice by itself.
      const at = now();
      const { id: invoiceId, state } = invoice;
      await this.serviceInvoiceRepository.requestCancellation({
        id: invoiceId,
        at,
        tx,
      });
      await this.operatorActions.record({
        at,
        operatorId,
        church: bill.church,
        kind: 'invoice_cancel_requested',
        reason,
        before: { ...recordedBill(facts), invoiceId, invoice: state },
        after: { cancellation: 'requested' },
        tx,
      });
      return { kind: 'requested', facts };
    });
  }

  private async lock({
    billId,
    tx,
  }: LockedBillInput): Promise<LockedBill | null> {
    const isLocked = await this.serviceInvoiceRepository.lockBill({
      billId,
      tx,
    });
    if (!isLocked) return null;
    const bill = await this.serviceInvoiceRepository.findBillForOperator({
      billId,
      tx,
    });
    const invoice = await this.serviceInvoiceRepository.findBillInvoice({
      billId,
      tx,
    });
    return bill && { bill, invoice };
  }
}

function noBill(): InvoiceRequestOutcome {
  return { kind: 'refused', refusal: { kind: 'no-bill' }, facts: null };
}

function factsOf({ bill, invoice }: LockedBill): InvoiceRequestFacts {
  return { bill, invoiceState: invoice?.state ?? null };
}

function recordedBill({ bill }: InvoiceRequestFacts) {
  const { billId, month, totalCentavos } = bill;
  return { billId, month: month.slice(0, MONTH_LENGTH), totalCentavos };
}
