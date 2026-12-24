import { addMinutes, calendarDayBounds, today } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type {
  CheckInvoicesJobDependencies,
  ReportLateInvoicesInput,
} from '../domain/contracts/application/check-invoices-job';
import { invoiceReport } from '../domain/errors/invoice-report-error';
import { INVOICE_TIME_ZONE } from '../domain/services/invoice/invoice-content';
import { INVOICE_LATE_MINUTES } from '../domain/services/invoice/invoice-late';
import { reportInvoiceRun, startInvoiceRun } from './invoice-run';

/**
 * The daily look at every invoice (spec #1553, section 5): follows those open
 * for over 24 hours, compares the provider's list with our rows, and tells the
 * Platform Operator of each late one, every day until it is solved.
 */
export class CheckInvoicesJob implements TimedJob {
  readonly name = 'billing.check-invoices';
  readonly intervalMs: number;
  private readonly invoiceSettings: CheckInvoicesJobDependencies['invoiceSettings'];
  private readonly invoiceFollower: CheckInvoicesJobDependencies['invoiceFollower'];
  private readonly serviceInvoiceRepository: CheckInvoicesJobDependencies['serviceInvoiceRepository'];
  private readonly errorReporter: CheckInvoicesJobDependencies['errorReporter'];
  private readonly logError: CheckInvoicesJobDependencies['logError'];
  private readonly runLimitMs: number;

  constructor({
    invoiceSettings,
    invoiceFollower,
    serviceInvoiceRepository,
    errorReporter,
    policy,
    logError,
  }: CheckInvoicesJobDependencies) {
    this.invoiceSettings = invoiceSettings;
    this.invoiceFollower = invoiceFollower;
    this.serviceInvoiceRepository = serviceInvoiceRepository;
    this.errorReporter = errorReporter;
    this.logError = logError;
    this.intervalMs = policy.checkInvoicesIntervalMs;
    this.runLimitMs = policy.providerRunLimitMs;
  }

  async run(): Promise<void> {
    const run = startInvoiceRun({
      job: this.name,
      settings: await this.invoiceSettings.read({}),
      limitMs: this.runLimitMs,
      logError: this.logError,
    });
    const timeZone = INVOICE_TIME_ZONE;
    const day = today({ instant: run.startedAt, timeZone });
    // One time for the whole day: a failed run is tried again within the hour,
    // and its reports must land in the same issues, without a new alert.
    const { start: repeatedAt } = calendarDayBounds({ day, timeZone });
    try {
      await this.invoiceFollower.followOpen({ run, side: 'before' });
      await this.invoiceFollower.checkListed({ run });
      await this.reportLate({ run, repeatedAt });
    } finally {
      // A refusal is written once and found by no later run.
      reportInvoiceRun({
        run,
        repeatedAt,
        errorReporter: this.errorReporter,
      });
    }
    if (run.failures.length > 0) throw run.failures[0];
  }

  private async reportLate({
    run,
    repeatedAt,
  }: ReportLateInvoicesInput): Promise<void> {
    const late = await this.serviceInvoiceRepository.listLate({
      createdBy: addMinutes({
        instant: run.startedAt,
        minutes: -INVOICE_LATE_MINUTES,
      }),
    });
    if (late.length === 0) return;
    const billIds = late.map(({ billId }) => billId);
    this.errorReporter.report(
      invoiceReport({ kind: 'late', billIds, at: repeatedAt }),
    );
  }
}
