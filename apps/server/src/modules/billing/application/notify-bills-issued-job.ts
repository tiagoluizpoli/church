import type { TimedJob } from '@lunalabs/timed-work';
import type { IBillMoneyNotices } from '../domain/contracts/application/bill-money-notices';
import type { LogError } from '../domain/contracts/application/charge-failure-line';
import type {
  EmailOneInput,
  NotifyBillsIssuedJobDependencies,
  TellOneInput,
} from '../domain/contracts/application/notify-bills-issued-job';
import type { BillNoticeRepository } from '../domain/contracts/infrastructure/bill-notice.repository';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';
import { chargeFailureLine } from './charge-failure-line';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** How many Bills the job reads at a time; a run reads every batch. */
export const NOTIFY_BILLS_ISSUED_BATCH_SIZE = 20;

/**
 * Tells the Owner and Finance, and the Billing Profile's email, that a Bill
 * was issued (spec #1551 section 9), each once, under the Bill's lock. The
 * Owner and Finance first, in their own transaction and with no provider
 * call: once its charge exists; at once with no Billing Profile; or
 * `billing.billIssuedFallbackHours` after issue without one. Then the billing
 * email, with the payable charge's provider page, read before its
 * transaction; while that charge has no page, the email waits for a later run.
 * A run reads every batch; a Bill whose page can't be read keeps
 * its email for the next run, and the run then fails with the first error,
 * so Timed work backs off and reports. Each Bill that fails writes its line.
 */
export class NotifyBillsIssuedJob implements TimedJob {
  readonly name = 'billing.notify-bills-issued';
  readonly intervalMs: number;
  private readonly paymentProvider: Pick<
    PaymentProvider,
    'getPaymentInstructions'
  >;
  private readonly billNoticeRepository: Pick<
    BillNoticeRepository,
    'listBillsToTell'
  >;
  private readonly moneyNotices: Pick<
    IBillMoneyNotices,
    'tellBillIssued' | 'emailBillIssued'
  >;
  private readonly unitOfWork: UnitOfWork;
  private readonly logError: LogError;

  constructor({
    paymentProvider,
    billNoticeRepository,
    moneyNotices,
    unitOfWork,
    policy,
    logError,
  }: NotifyBillsIssuedJobDependencies) {
    this.paymentProvider = paymentProvider;
    this.billNoticeRepository = billNoticeRepository;
    this.moneyNotices = moneyNotices;
    this.unitOfWork = unitOfWork;
    this.logError = logError;
    this.intervalMs = policy.notifyBillsIssuedIntervalMs;
  }

  async run(): Promise<void> {
    const failures: unknown[] = [];
    let after: string | undefined;
    do {
      const batch = await this.billNoticeRepository.listBillsToTell({
        limit: NOTIFY_BILLS_ISSUED_BATCH_SIZE,
        after,
      });
      for (const bill of batch) {
        try {
          await this.tellOne({ bill });
        } catch (error) {
          const { billId, chargeReference } = bill;
          this.logError(
            chargeFailureLine({
              job: this.name,
              billId,
              ...(chargeReference !== null && { chargeReference }),
              error,
            }),
          );
          failures.push(error);
        }
      }
      after = batch.at(-1)?.billId;
    } while (after);
    if (failures.length > 0) throw failures[0];
  }

  /** The Owner and Finance, then the billing email, each in its own transaction. */
  private async tellOne({ bill }: TellOneInput): Promise<void> {
    const { billId, chargeReference } = bill;
    await this.unitOfWork.run((tx) =>
      this.moneyNotices.tellBillIssued({ billId, tx }),
    );
    if (bill.emailOwed && chargeReference !== null) {
      await this.emailOne({ billId, chargeReference });
    }
  }

  /** The billing email with that charge's page; its reader may have no login. */
  private async emailOne({
    billId,
    chargeReference,
  }: EmailOneInput): Promise<void> {
    const { cardPageUrl: paymentUrl } =
      await this.paymentProvider.getPaymentInstructions({
        chargeId: chargeReference,
      });
    // No page yet: the email stays owed, so a later run reads it again.
    if (paymentUrl === null) return;
    await this.unitOfWork.run((tx) =>
      this.moneyNotices.emailBillIssued({
        billId,
        chargeReference,
        paymentUrl,
        tx,
      }),
    );
  }
}
