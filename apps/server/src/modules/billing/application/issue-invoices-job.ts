import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { InvoiceRunInput } from '../domain/contracts/application/invoice-sender';
import type { IssueInvoicesJobDependencies } from '../domain/contracts/application/issue-invoices-job';
import { invoiceReport } from '../domain/errors/invoice-report-error';
import { InvoiceSettingError } from '../domain/errors/invoice-setting-error';
import { reportInvoiceRun, startInvoiceRun } from './invoice-run';

/**
 * Issues the invoice of each qualifying Bill and follows it for its first 24
 * hours (spec #1553, section 5); `billing.check-invoices` goes on from there.
 * A step's failure never stops the next: what was sent is followed even while
 * nothing can be sent. The run then fails, so Timed work retries and reports
 * the 5th failure in a row.
 */
export class IssueInvoicesJob implements TimedJob {
  readonly name = 'billing.issue-invoices';
  readonly intervalMs: number;
  private readonly invoiceSettings: IssueInvoicesJobDependencies['invoiceSettings'];
  private readonly invoiceSender: IssueInvoicesJobDependencies['invoiceSender'];
  private readonly invoiceFollower: IssueInvoicesJobDependencies['invoiceFollower'];
  private readonly serviceInvoiceRepository: IssueInvoicesJobDependencies['serviceInvoiceRepository'];
  private readonly errorReporter: IssueInvoicesJobDependencies['errorReporter'];
  private readonly logError: IssueInvoicesJobDependencies['logError'];
  private readonly runLimitMs: number;

  constructor({
    invoiceSettings,
    invoiceSender,
    invoiceFollower,
    serviceInvoiceRepository,
    errorReporter,
    policy,
    logError,
  }: IssueInvoicesJobDependencies) {
    this.invoiceSettings = invoiceSettings;
    this.invoiceSender = invoiceSender;
    this.invoiceFollower = invoiceFollower;
    this.serviceInvoiceRepository = serviceInvoiceRepository;
    this.errorReporter = errorReporter;
    this.logError = logError;
    this.intervalMs = policy.issueInvoicesIntervalMs;
    this.runLimitMs = policy.providerRunLimitMs;
  }

  async run(): Promise<void> {
    const run = startInvoiceRun({
      job: this.name,
      settings: await this.invoiceSettings.read({}),
      limitMs: this.runLimitMs,
      logError: this.logError,
    });
    try {
      await this.invoiceSender.addDue({ run });
      await this.invoiceSender.sendWaiting({ run });
      await this.invoiceFollower.followOpen({ run, side: 'since' });
      await this.reportValidOnUnpaidBills();
    } finally {
      // A refusal is written once and found by no later run.
      reportInvoiceRun({ run, errorReporter: this.errorReporter });
    }
    this.checkSettings({ run });
    if (run.failures.length > 0) throw run.failures[0];
  }

  /** Reported first, then noted: a crash between repeats it, never loses it. */
  private async reportValidOnUnpaidBills(): Promise<void> {
    // Noted as of now, so a refund learnt during the scan is reported next.
    const at = now();
    const found = await this.serviceInvoiceRepository.listValidOnUnpaidBills();
    if (found.length === 0) return;
    this.errorReporter.report(
      invoiceReport({
        kind: 'valid-on-unpaid-bill',
        billIds: found.map(({ billId }) => billId),
        at,
      }),
    );
    await this.serviceInvoiceRepository.markUnpaidReported({
      ids: found.map(({ id }) => id),
      at,
    });
  }

  /** A start date, or an operator's row, that waits for a setting fails the run. */
  private checkSettings({ run }: InvoiceRunInput): void {
    const { opensOn, startDateProblem, taxValueProblems } = run.settings;
    const needsTaxValues = opensOn || startDateProblem || run.needsTaxValues;
    const problems = [
      ...(startDateProblem ? [startDateProblem] : []),
      ...(needsTaxValues ? taxValueProblems : []),
    ];
    if (problems.length === 0) return;
    for (const { setting, why } of problems) {
      this.logError(`[${this.name}] invoices wait for ${setting}: ${why}`);
    }
    run.failures.push(
      new InvoiceSettingError({
        settings: problems.map(({ setting }) => setting),
      }),
    );
  }
}
