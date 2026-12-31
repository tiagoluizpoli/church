import { now } from '@lunalabs/time';
import type {
  BillInvoiceDownload,
  BillInvoiceReaderDependencies,
  BillInvoices,
  BillInvoiceView,
  IBillInvoiceReader,
  OpenBillInvoiceInput,
  ReadBillInvoicesInput,
} from '../domain/contracts/application/bill-invoice-reader';
import { serviceInvoiceStandingOf } from '../domain/services/invoice/service-invoice-standing';

const NOT_AVAILABLE: BillInvoiceDownload = { kind: 'not-available' };

/**
 * The Service Invoices of a Church's Bills, for Faturamento (spec #1553,
 * section 9): the live try of each, else its newest, names its state. With
 * billing off the last saved state is still shown.
 */
export class BillInvoiceReader implements IBillInvoiceReader {
  private readonly billInvoiceRepository: BillInvoiceReaderDependencies['billInvoiceRepository'];
  private readonly invoiceSettings: BillInvoiceReaderDependencies['invoiceSettings'];
  private readonly invoiceProvider: BillInvoiceReaderDependencies['invoiceProvider'];

  constructor({
    billInvoiceRepository,
    invoiceSettings,
    invoiceProvider,
  }: BillInvoiceReaderDependencies) {
    this.billInvoiceRepository = billInvoiceRepository;
    this.invoiceSettings = invoiceSettings;
    this.invoiceProvider = invoiceProvider;
  }

  async read({
    churchId,
    billIds,
  }: ReadBillInvoicesInput): Promise<BillInvoices> {
    const repository = this.billInvoiceRepository;
    const { isOn, opensOn } = await this.invoiceSettings.read({});
    const facts = await repository.listFacts({
      churchId,
      billIds,
      opensOn: isOn ? opensOn : null,
    });
    const at = now();
    const byBillId = new Map<string, BillInvoiceView>();
    for (const { billId, isBillPaid, invoice, qualifies } of facts) {
      const state = serviceInvoiceStandingOf({
        invoice,
        isBillPaid,
        willBeIssued: qualifies,
        at,
      });
      if (!state) continue;
      const canDownload =
        state === 'ready' &&
        invoice?.provider === this.invoiceProvider?.provider;
      byBillId.set(billId, { state, canDownload });
    }
    const showsServiceInvoices =
      isOn || (await repository.hasAny({ churchId }));
    return { showsServiceInvoices, byBillId };
  }

  /**
   * The provider answers with a link only for an invoice still valid there,
   * so one cancelled since our last read is refused.
   */
  async openDownload({
    churchId,
    billId,
  }: OpenBillInvoiceInput): Promise<BillInvoiceDownload> {
    const [facts] = await this.billInvoiceRepository.listFacts({
      churchId,
      billIds: [billId],
      opensOn: null,
    });
    if (!facts) return { kind: 'not-found' };
    const { invoice } = facts;
    const provider = this.invoiceProvider;
    if (invoice?.state !== 'authorised') return NOT_AVAILABLE;
    const { provider: issuedBy, providerInvoiceId: invoiceId } = invoice;
    if (provider?.provider !== issuedBy || !invoiceId) return NOT_AVAILABLE;
    const read = await provider.read({ invoiceId });
    if (!read?.pdfUrl) return NOT_AVAILABLE;
    return { kind: 'ready', pdfUrl: read.pdfUrl };
  }
}
