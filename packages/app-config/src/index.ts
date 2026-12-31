import { z } from 'zod';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const positiveInt = z.number().int().positive();

export const appConfigSchema = z.object({
  /** Product name on app-branded (church-less) email. Placeholder until branding is decided. */
  appName: z.string().trim().min(1),
  /** Platform site the email credit links to; the credit is plain text while unset. */
  platformSiteUrl: z.url().optional(),
  /** Parked features: false = UI hidden and server route not registered. */
  parked: z.object({
    auditPanel: z.boolean(),
    commandPalette: z.boolean(),
  }),
  /** Better Auth organization options; omitted or 0 there means a cap of 100. */
  auth: z.object({ organizationMembershipLimit: positiveInt }),
  churchInvitation: z.object({ ttlMs: positiveInt }),
  ministryInvitation: z.object({ ttlMs: positiveInt }),
  invitationResend: z.object({
    cooldownMs: positiveInt,
    dailyCap: positiveInt,
    windowMs: positiveInt,
  }),
  verificationCode: z.object({
    ttlMs: positiveInt,
    resendCooldownMs: positiveInt,
    maxAttempts: positiveInt,
  }),
  passwordReset: z.object({ ttlMs: positiveInt }),
  /** Where a person writes about their data; the Account deletion screen and email name it. */
  privacyEmail: z.email(),
  /** Where a church writes about a bill that looks wrong; null shows no address. */
  supportEmail: z.email().nullable(),
  /** The names an Account deletion leaves in the logs, kept for a year (spec #1545). */
  logNames: z.object({
    /** How often the `logs.clear-expired-names` timed job runs. */
    clearIntervalMs: positiveInt,
    /** How many entries of one log a statement clears; a run clears every batch. */
    clearBatchSize: positiveInt,
  }),
  /** Invitation links: limits follow the person, not the network (#1583). */
  redemptionRateLimit: z.object({
    /** Per invitation and action, or per account once signed in. */
    perPerson: z.object({ windowMs: positiveInt, maxRequests: positiveInt }),
    /** Loose flood guard per client IP, above a congregation on one Wi-Fi. */
    perIp: z.object({ windowMs: positiveInt, maxRequests: positiveInt }),
  }),
  /** Volunteer Transfer reviews and confirms, per signed-in account. */
  volunteerTransferRateLimit: z.object({
    windowMs: positiveInt,
    maxRequests: positiveInt,
  }),
  /** Account photo uploads, per signed-in account; removing is never limited (#1773). */
  accountPhotoUploadRateLimit: z.object({
    windowMs: positiveInt,
    maxRequests: positiveInt,
  }),
  /** Sign-in-free Public Church Profile reads, per client IP. */
  publicProfileRateLimit: z.object({
    windowMs: positiveInt,
    maxRequests: positiveInt,
  }),
  /** Browser crash reports relayed to the error tracker (ADR 0014). */
  errorReportTunnel: z.object({
    /** The API route the web and desktop SDKs send crash reports to. */
    path: z.string().startsWith('/'),
    windowMs: positiveInt,
    maxRequests: positiveInt,
    /** A tracker that takes longer is dropped; the browser never waits on it. */
    forwardTimeoutMs: positiveInt,
  }),
  outbox: z.object({
    maxAttempts: positiveInt,
    backoffCapMinutes: positiveInt,
    /** A row left `processing` this long is considered stranded and retried. */
    processingLeaseMs: positiveInt,
    /**
     * How long the email provider remembers an idempotency key (Resend: 24
     * hours). An email attempt at or past this age since its first attempt
     * is failed terminally rather than risk an undeduplicated duplicate.
     */
    emailIdempotencyRetentionMs: positiveInt,
    /**
     * How long a sent row is kept. Older ones are deleted unless a
     * `notification` row or an Invitation's delivery history still reads them.
     */
    sentRetentionMs: positiveInt,
    /** How often the `outbox.prune-sent` timed job deletes sent rows, and empties failed ones, past their retention. */
    sentPruneIntervalMs: positiveInt,
    /** How long after its last try a failed row keeps its address and text (#2076). */
    failedRetentionMs: positiveInt,
    /** How many failed rows one run empties; the rest wait for the next run. */
    failedBatchSize: positiveInt,
  }),
  /** Timed work: the app's repeating jobs, run on their own loop (spec #1548). */
  timedWork: z.object({
    /** How often the loop looks for due jobs; a job runs at most this late. */
    pollIntervalMs: positiveInt,
    /** A run past this counts as failed, and a claim this old is a lost run. */
    runLimitMs: positiveInt,
    /** The longest wait before a failed job is tried again. */
    backoffCapMinutes: positiveInt,
    /** The failure in a row that sends the one error report. */
    reportAfterFailures: positiveInt,
  }),
  /** A Module turned off while a time block runs (spec #1549). */
  moduleTurnOff: z.object({
    /**
     * The longest a turn-off waits for a running time block when the Platform
     * Operator set none: the row `module_turn_off_max_wait` in
     * `runtime_configuration` overrides it.
     */
    defaultMaxWaitHours: positiveInt,
    /** How often the `modules.apply-turn-offs` timed job looks at the waiting ones. */
    applyIntervalMs: positiveInt,
    /** How many Churches the job reads at a time; a run reads every batch. */
    applyBatchSize: positiveInt,
    /**
     * How long the job waits for a lock. Past it that Church fails, is tried
     * again on the next run, and the job goes on to the next one.
     */
    applyLockWaitMs: positiveInt,
  }),
  /** An off Module's data, kept for a period then deleted (spec #1555). */
  moduleRetention: z.object({
    /** How often the `modules.retain-off-data` timed job looks at the off Modules. */
    intervalMs: positiveInt,
    /** How many off Modules the job reads at a time; a run reads every batch. */
    batchSize: positiveInt,
    /** How long a deletion waits for each of its locks before that Church fails alone. */
    lockWaitMs: positiveInt,
  }),
  /** Billing (spec #1550). */
  billing: z.object({
    /** A paid Module's Trial: its start day and the days after it, in the Church's time zone. */
    trialDays: positiveInt,
    /** The Trial-ending notices, by the days before its last day they go out. */
    trialNoticeDays: z.array(positiveInt),
    /** How often the `billing.notify-trial-ending` timed job looks for a notice due. */
    trialNoticeIntervalMs: positiveInt,
    /** How often the `billing.notify-courtesy-ending` timed job looks for a Courtesy's ending notice due. */
    courtesyNoticeIntervalMs: positiveInt,
    /** How often the `billing.count-members` timed job counts the Churches' members. */
    memberCountIntervalMs: positiveInt,
    /** The share of a Member Range's upper boundary whose reach sends the approaching notice. */
    rangeApproachingRatio: z.number().gt(0).lt(1),
    /** How often the `billing.issue-bills` timed job issues the month's Bills. */
    issueBillsIntervalMs: positiveInt,
    /** How often the `billing.create-charges` timed job charges unpaid Bills. */
    createChargesIntervalMs: positiveInt,
    /** How often the `billing.process-payment-events` timed job applies webhook hints. */
    processPaymentEventsIntervalMs: positiveInt,
    /** How often the `billing.reconcile-payments` timed job reads every charge again. */
    reconcileIntervalMs: positiveInt,
    /** How far back reconciliation lists refunded and charged-back charges, in days. */
    reconcileReversalDays: positiveInt,
    /**
     * How often the `billing.clean-provider` timed job makes the provider calls
     * owed: a deleted Church's customers and authorization, and the charges
     * no Bill keeps.
     */
    cleanProviderIntervalMs: positiveInt,
    /** How often the `billing.notify-bills-issued` timed job tells of issued Bills. */
    notifyBillsIssuedIntervalMs: positiveInt,
    /**
     * How long a run of `billing.create-charges`, `billing.process-payment-events`,
     * `billing.notify-bills-issued`, `billing.issue-invoices`,
     * `billing.check-invoices` or `billing.notify-payments-confirmed` starts
     * new provider work; the rest is the next run's. Well below `timedWork.runLimitMs`: the last row may still take
     * several calls.
     */
    providerRunLimitMs: positiveInt,
    /** How often the `billing.apply-grace` timed job sends the Grace Period notices. */
    applyGraceIntervalMs: positiveInt,
    /** How often the `billing.issue-invoices` timed job sends invoices and follows the last day's. */
    issueInvoicesIntervalMs: positiveInt,
    /** How often the `billing.check-invoices` timed job checks older invoices and the provider's list. */
    checkInvoicesIntervalMs: positiveInt,
    /** How often the `billing.notify-payments-confirmed` timed job sends what waited for an invoice. */
    notifyPaymentsConfirmedIntervalMs: positiveInt,
    /** Hours after issue with no charge before "Bill issued" goes without the link. */
    billIssuedFallbackHours: positiveInt,
    /**
     * Pix Automático (spec #1551 section 8), per deployment. Off everywhere:
     * it may not be turned on before ticket 12 (#1796) proves it on the
     * Asaas sandbox. While off, `startPixAutomatic` and `cancelPixAutomatic`
     * are refused and every charge is an ordinary one.
     */
    pixAutomaticEnabled: z.boolean(),
    /**
     * The days after a Pix Automático charge's due day its failed attempt is
     * tried again: at most three, within the 7 days Banco Central allows
     * (Asaas's `ALLOW_THREE_IN_SEVEN_DAYS`).
     */
    pixAutomaticRetryDays: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(3)
      .refine(
        (days) => days.every((day, index) => day > (days[index - 1] ?? 0)),
        { message: 'retry days go up' },
      ),
    /** How often the `billing.check-pix-automatic` timed job reads Pix Automático charges again. */
    checkPixAutomaticIntervalMs: positiveInt,
    /** The payment provider's webhook (spec #1551 section 7), outside `/api/v1`. */
    paymentWebhook: z.object({
      path: z.string().startsWith('/'),
      windowMs: positiveInt,
      maxRequests: positiveInt,
    }),
  }),
  /** The Owner handing the Church on (spec #1544). */
  ownershipTransfer: z.object({
    /**
     * The wait when the Platform Operator set none: the row
     * `ownership_transfer_wait` in `runtime_configuration` overrides it.
     */
    defaultWaitHours: positiveInt,
    /** How often the `ownership.complete-transfers` timed job completes due ones. */
    completionIntervalMs: positiveInt,
    /** How many due transfers the job reads at a time; a run reads every batch. */
    completionBatchSize: positiveInt,
    /**
     * How long a completion waits for a lock. Past it the transfer fails, is
     * tried again on the next run, and the job goes on to the next one.
     */
    completionLockWaitMs: positiveInt,
  }),
  swapRequest: z.object({
    /** The reason (the request's note) needs at least this many trimmed characters. */
    noteMinLength: positiveInt,
    noteMaxLength: positiveInt,
  }),
  /**
   * The undo window (UI: Desfazer): how long a reversible change can be taken
   * back while the Notifications it causes wait. The server fills it from
   * `UNDO_WINDOW_SECONDS` (Platform Operator, per environment); this value is
   * the default when that is unset.
   */
  undoWindow: z.object({ lengthMs: positiveInt }),
  availability: z.object({
    /** How long a Schedule must wait between reminders. */
    reminderCooldownMs: positiveInt,
  }),
  notifications: z.object({
    /** Independent channel switches; a disabled sink is skipped for that processing. */
    email: z.object({ enabled: z.boolean() }),
    inbox: z.object({ enabled: z.boolean() }),
    /** How often the web refetches the member inbox while online. */
    pollIntervalMs: positiveInt,
    /** Inbox page size when the request names none, and the most it may ask for. */
    pageSize: positiveInt,
    maxPageSize: positiveInt,
  }),
  volunteerDashboard: z.object({
    /** The most upcoming assignments the dashboard returns; the full list lives on My schedule. */
    upcomingLimit: positiveInt,
  }),
  people: z.object({
    /** People directory page size when the request names none, and the most it may ask for. */
    pageSize: positiveInt,
    maxPageSize: positiveInt,
    /** The most the Schedule answers roster may ask for; the web shows everyone in one request. */
    answersMaxPageSize: positiveInt,
  }),
  invitations: z.object({
    /** Invitation list page size when the request names none, and the most it may ask for. */
    pageSize: positiveInt,
    maxPageSize: positiveInt,
  }),
  schedules: z.object({
    /** Schedules list page size when the request names none, and the most it may ask for. */
    pageSize: positiveInt,
    maxPageSize: positiveInt,
  }),
  ministries: z.object({
    /** Ministries management list page size when the request names none, and the most it may ask for. */
    pageSize: positiveInt,
    maxPageSize: positiveInt,
  }),
  /** MVP choice until user settings exist. */
  defaultLocale: z.enum(['en', 'pt-BR']),
  /** Cookie holding the chosen locale; written by the `?lang=` override. */
  localeCookieName: z.string().min(1),
  localeQueryParam: z.string().min(1),
});

export type AppConfig = z.infer<typeof appConfigSchema>;

export const appConfig = appConfigSchema.parse({
  appName: 'Church',
  parked: {
    auditPanel: false,
    commandPalette: false,
  },
  // No practical MVP cap on Church Members per Church.
  auth: { organizationMembershipLimit: 1_000_000 },
  churchInvitation: { ttlMs: 7 * DAY_MS },
  ministryInvitation: { ttlMs: 7 * DAY_MS },
  invitationResend: { cooldownMs: MINUTE_MS, dailyCap: 10, windowMs: DAY_MS },
  verificationCode: {
    ttlMs: 10 * MINUTE_MS,
    resendCooldownMs: MINUTE_MS,
    maxAttempts: 5,
  },
  passwordReset: { ttlMs: HOUR_MS },
  // shortcut: a placeholder address; the real one comes with the platform domain (#1371), before launch.
  privacyEmail: 'privacidade@church.local',
  // shortcut: the owner's own address; the real one comes with the platform domain (#1371), before launch.
  supportEmail: 'tiagoluizpoli@gmail.com',
  logNames: { clearIntervalMs: DAY_MS, clearBatchSize: 500 },
  redemptionRateLimit: {
    perPerson: { windowMs: MINUTE_MS, maxRequests: 30 },
    perIp: { windowMs: MINUTE_MS, maxRequests: 1_000 },
  },
  volunteerTransferRateLimit: { windowMs: MINUTE_MS, maxRequests: 30 },
  accountPhotoUploadRateLimit: { windowMs: HOUR_MS, maxRequests: 10 },
  publicProfileRateLimit: { windowMs: MINUTE_MS, maxRequests: 60 },
  errorReportTunnel: {
    path: '/api/error-reports',
    windowMs: MINUTE_MS,
    maxRequests: 10,
    forwardTimeoutMs: 3 * SECOND_MS,
  },
  outbox: {
    maxAttempts: 5,
    backoffCapMinutes: 60,
    processingLeaseMs: 10 * MINUTE_MS,
    emailIdempotencyRetentionMs: DAY_MS,
    sentRetentionMs: 30 * DAY_MS,
    sentPruneIntervalMs: HOUR_MS,
    failedRetentionMs: 30 * DAY_MS,
    failedBatchSize: 500,
  },
  timedWork: {
    pollIntervalMs: 10 * SECOND_MS,
    runLimitMs: 10 * MINUTE_MS,
    backoffCapMinutes: 60,
    reportAfterFailures: 5,
  },
  moduleTurnOff: {
    defaultMaxWaitHours: 24,
    applyIntervalMs: MINUTE_MS,
    applyBatchSize: 20,
    applyLockWaitMs: 5 * SECOND_MS,
  },
  moduleRetention: {
    intervalMs: HOUR_MS,
    batchSize: 10,
    lockWaitMs: 5 * SECOND_MS,
  },
  billing: {
    trialDays: 30,
    trialNoticeDays: [7, 1],
    trialNoticeIntervalMs: HOUR_MS,
    courtesyNoticeIntervalMs: HOUR_MS,
    memberCountIntervalMs: 6 * HOUR_MS,
    rangeApproachingRatio: 0.9,
    issueBillsIntervalMs: 15 * MINUTE_MS,
    createChargesIntervalMs: MINUTE_MS,
    processPaymentEventsIntervalMs: MINUTE_MS,
    reconcileIntervalMs: DAY_MS,
    reconcileReversalDays: 180,
    cleanProviderIntervalMs: MINUTE_MS,
    notifyBillsIssuedIntervalMs: MINUTE_MS,
    providerRunLimitMs: 2 * MINUTE_MS,
    applyGraceIntervalMs: MINUTE_MS,
    issueInvoicesIntervalMs: 10 * MINUTE_MS,
    checkInvoicesIntervalMs: DAY_MS,
    notifyPaymentsConfirmedIntervalMs: MINUTE_MS,
    billIssuedFallbackHours: 6,
    pixAutomaticEnabled: false,
    pixAutomaticRetryDays: [1, 3, 6],
    checkPixAutomaticIntervalMs: HOUR_MS,
    paymentWebhook: {
      path: '/webhooks/payments/asaas',
      windowMs: MINUTE_MS,
      maxRequests: 600,
    },
  },
  ownershipTransfer: {
    defaultWaitHours: 24,
    completionIntervalMs: MINUTE_MS,
    completionBatchSize: 20,
    completionLockWaitMs: 5 * SECOND_MS,
  },
  swapRequest: { noteMinLength: 10, noteMaxLength: 500 },
  undoWindow: { lengthMs: 10 * SECOND_MS },
  availability: { reminderCooldownMs: DAY_MS },
  notifications: {
    email: { enabled: true },
    inbox: { enabled: true },
    pollIntervalMs: 2 * MINUTE_MS,
    pageSize: 20,
    maxPageSize: 50,
  },
  volunteerDashboard: { upcomingLimit: 5 },
  people: { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 },
  invitations: { pageSize: 20, maxPageSize: 50 },
  schedules: { pageSize: 20, maxPageSize: 50 },
  ministries: { pageSize: 20, maxPageSize: 50 },
  defaultLocale: 'pt-BR',
  localeCookieName: 'church_locale',
  localeQueryParam: 'lang',
});

/** A copy of the config with every parked switch on (tests, OpenAPI export). */
export function withAllParkedOn(config: AppConfig): AppConfig {
  const parked = Object.fromEntries(
    Object.keys(config.parked).map((key) => [key, true]),
  );
  return appConfigSchema.parse({ ...config, parked });
}
