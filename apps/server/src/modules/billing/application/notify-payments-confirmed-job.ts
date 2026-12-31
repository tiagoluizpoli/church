import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import { z } from 'zod';
import type { InvoiceLink } from '../domain/contracts/application/bill-money-notices';
import type {
  NotifyPaymentsConfirmedJobDependencies,
  SendPaymentConfirmedInput,
  WaitingBillInput,
} from '../domain/contracts/application/notify-payments-confirmed-job';
import type { WaitingPaymentConfirmed } from '../domain/contracts/infrastructure/bill-notice.repository';
import { paymentConfirmedStepOf } from '../domain/services/invoice/payment-confirmed-step';
import { startInvoiceRun } from './invoice-run';

const HTTPS_URL = z.url({ protocol: /^https$/ });

/**
 * Sends each "Payment confirmed" that waits for its Service Invoice (spec
 * #1553, section 8), once: with the PDF's link when the invoice is authorised,
 * or 24 hours after we learnt of the payment without it. The link is read just
 * before the transaction that sends, never inside it. Bills that need no link
 * go first, then the others by who waits longest: a provider that hangs uses
 * up a run and must not hold back the rest. A link that can't be read fails
 * the run once every Bill had its turn, so Timed work retries and reports.
 */
export class NotifyPaymentsConfirmedJob implements TimedJob {
  readonly name = 'billing.notify-payments-confirmed';
  readonly intervalMs: number;
  private readonly invoiceProvider: NotifyPaymentsConfirmedJobDependencies['invoiceProvider'];
  private readonly invoiceSettings: NotifyPaymentsConfirmedJobDependencies['invoiceSettings'];
  private readonly billNoticeRepository: NotifyPaymentsConfirmedJobDependencies['billNoticeRepository'];
  private readonly churchAccessRepository: NotifyPaymentsConfirmedJobDependencies['churchAccessRepository'];
  private readonly moneyNotices: NotifyPaymentsConfirmedJobDependencies['moneyNotices'];
  private readonly unitOfWork: NotifyPaymentsConfirmedJobDependencies['unitOfWork'];
  private readonly logError: NotifyPaymentsConfirmedJobDependencies['logError'];
  private readonly runLimitMs: number;

  constructor({
    invoiceProvider,
    invoiceSettings,
    billNoticeRepository,
    churchAccessRepository,
    moneyNotices,
    unitOfWork,
    policy,
    logError,
  }: NotifyPaymentsConfirmedJobDependencies) {
    this.invoiceProvider = invoiceProvider;
    this.invoiceSettings = invoiceSettings;
    this.billNoticeRepository = billNoticeRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.moneyNotices = moneyNotices;
    this.unitOfWork = unitOfWork;
    this.logError = logError;
    this.intervalMs = policy.notifyPaymentsConfirmedIntervalMs;
    this.runLimitMs = policy.providerRunLimitMs;
  }

  async run(): Promise<void> {
    const settings = await this.invoiceSettings.read({});
    const run = startInvoiceRun({
      job: this.name,
      settings,
      limitMs: this.runLimitMs,
      logError: this.logError,
    });
    const waitingBills =
      await this.billNoticeRepository.listWaitingPaymentsConfirmed({
        opensOn: settings.isOn ? settings.opensOn : null,
      });
    const nameOf = ({ billId }: WaitingPaymentConfirmed) => `bill=${billId}`;
    const needingLink: WaitingPaymentConfirmed[] = [];
    await run.each({
      rows: waitingBills.filter((waiting) => this.isDue({ waiting })),
      nameOf,
      handle: async (waiting) => {
        if (await this.needsLink({ waiting })) needingLink.push(waiting);
        else await this.send({ waiting, link: null });
      },
    });
    await run.each({
      rows: needingLink,
      nameOf,
      handle: (waiting) => this.sendWithLink({ waiting }),
    });
    if (run.failures.length > 0) throw run.failures[0];
  }

  /** Something to send now, if its link can be read. */
  private isDue({ waiting }: WaitingBillInput): boolean {
    const step = paymentConfirmedStepOf({
      ...waiting,
      hasLink: true,
      at: now(),
    });
    return step !== 'wait';
  }

  private async needsLink({ waiting }: WaitingBillInput): Promise<boolean> {
    const { churchId, billingEmail } = waiting;
    const step = paymentConfirmedStepOf({
      ...waiting,
      hasLink: true,
      at: now(),
    });
    if (step !== 'ready') return false;
    return await this.unitOfWork.run((tx) =>
      this.moneyNotices.needsInvoiceLink({ churchId, billingEmail, tx }),
    );
  }

  /** A failed read still lets the message go once its 24 hours are over. */
  private async sendWithLink({ waiting }: WaitingBillInput): Promise<void> {
    let link: InvoiceLink | null = null;
    try {
      link = await this.readLink({ waiting });
    } catch (error) {
      await this.send({ waiting, link: null });
      throw error;
    }
    await this.send({ waiting, link });
  }

  private async readLink({
    waiting: { invoice },
  }: WaitingBillInput): Promise<InvoiceLink | null> {
    const provider = this.invoiceProvider;
    const invoiceId = invoice?.providerInvoiceId;
    if (!invoiceId || invoice.provider !== provider?.provider) return null;
    const read = await provider.read({ invoiceId });
    // Not a link an email could open: as good as none, and never logged.
    const url = HTTPS_URL.safeParse(read?.pdfUrl);
    return url.success ? { invoiceId, url: url.data } : null;
  }

  /** The Church's lock, then the Bill's, under which it is decided again. */
  private async send({
    waiting: { billId, churchId },
    link,
  }: SendPaymentConfirmedInput): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      await this.moneyNotices.sendWaitingPaymentConfirmed({ billId, link, tx });
    });
  }
}
