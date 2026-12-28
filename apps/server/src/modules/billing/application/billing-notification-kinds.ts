import {
  addCalendarDays,
  type CalendarDay,
  compareCalendarDays,
  now,
  today,
} from '@lunalabs/time';
import {
  type BillIssuedDeliveryFacts,
  type BillingLockAppliedDeliveryFacts,
  type BillingLockAppliedEmailDeliveryFacts,
  type BillingNotificationRequestDataOf,
  type BillingUnlockedDeliveryFacts,
  type BillOverdueDeliveryFacts,
  type BillReopenedDeliveryFacts,
  type BillWaivedDeliveryFacts,
  billIssuedNotificationDataSchema,
  billingLockAppliedNotificationDataSchema,
  billingNotificationDeliveryFactsSchemas,
  billingNotificationRequestDataSchemas,
  billingUnlockedNotificationDataSchema,
  billOverdueInboxDataSchema,
  billOverdueNotificationDataSchema,
  billReopenedNotificationDataSchema,
  billWaivedNotificationDataSchema,
  type CourtesyEndingDeliveryFacts,
  courtesyEndingNotificationDataSchema,
  type DebtStillOwedDeliveryFacts,
  debtStillOwedNotificationDataSchema,
  type MemberRangeApproachingDeliveryFacts,
  type MemberRangeCrossedDeliveryFacts,
  type ModuleDataDeletionDeliveryFacts,
  type ModuleTurnedOffAutomaticallyEmailDeliveryFacts,
  type ModuleTurnedOffDeliveryFacts,
  memberRangeApproachingNotificationDataSchema,
  memberRangeCrossedNotificationDataSchema,
  moduleDataDeletionNotificationDataSchema,
  moduleTurnedOffNotificationDataSchema,
  type PaymentAttemptFailedDeliveryFacts,
  type PaymentConfirmedDeliveryFacts,
  type PaymentMethodOnFileDeliveryFacts,
  type PaymentMethodStoppedDeliveryFacts,
  type PixAutomaticUnavailableDeliveryFacts,
  type PriceChangeDeliveryFacts,
  paymentAttemptFailedNotificationDataSchema,
  paymentConfirmedNotificationDataSchema,
  paymentMethodOnFileNotificationDataSchema,
  paymentMethodStoppedNotificationDataSchema,
  pixAutomaticUnavailableNotificationDataSchema,
  priceChangeNotificationDataSchema,
  RETENTION_WARNING_KINDS,
  type TermsVersionDeliveryFacts,
  type TrialEndingDeliveryFacts,
  termsVersionNotificationDataSchema,
  trialEndingNotificationDataSchema,
} from '../domain/billing-notification-kinds';
import {
  BILLING_TRANSACTIONAL_KIND,
  billingTransactionalPayloadSchema,
} from '../domain/billing-transactional-email';
import type {
  AudienceBellData,
  AudienceOfInput,
  BillingNotificationKindsDependencies,
  ChurchNameOfInput,
  ChurchPageUrlInput,
  IBillingNotificationKinds,
  LockOnNowInput,
  RecipientInput,
  ReplaceTransactionalInput,
  RetentionWarningKindInput,
  RetentionWarningNow,
  RetentionWarningNowInput,
  TransactionalEmail,
  TransactionalEmailOfInput,
  TransactionalFate,
  TransactionalFateInput,
  WrapHandlerInput,
} from '../domain/contracts/application/billing-notification-kinds';
import { withQueuedIdentity } from '@/modules/core/application/queued-church-identity';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  EmailMessageHandler,
  InboxPageInput,
  NotificationKindHandler,
} from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type {
  BillingTransactionalOutboxMessage,
  OutboxMessage,
} from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import { Notification } from '@/modules/core/domain/entities/notification';
import { recipientLocale } from '@/modules/core/domain/services/notifications/recipient-locale';
import { webLink } from '@/modules/core/domain/services/notifications/web-link';
import { retentionWarningDay } from '@/modules/core/domain/services/retention/retention-rule';
import { parseRetentionMonths } from '@/modules/core/domain/services/retention/retention-settings';

/** Faturamento and Módulos in the web app. */
const BILLING_PATH = '/app/billing';
const MODULES_PATH = '/app/modules';

/**
 * Billing's notification kinds (spec #1550, section 8, and #1551, section 9),
 * and its Transactional emails to the Billing Profile's email. Every billing kind
 * is sent whatever a Module's state; those queued for the Owner and Finance
 * answer "is this still wanted?" with whether the person may still see the
 * bills (section 9), so a former Finance holder is told nothing. The Lock and
 * turn-off bells, which also reach managers, the retention warnings (#1913)
 * and the overdue notices (#1918) read their facts again on every attempt. An
 * email that asks for something has a button (#1990): Faturamento, which the
 * Owner and Finance can open, or Módulos, only for who may open it, so not
 * Finance. The Module and Terms bells link nowhere.
 */
export class BillingNotificationKinds implements IBillingNotificationKinds {
  private readonly churchRepository: BillingNotificationKindsDependencies['churchRepository'];
  private readonly billingAudienceRepository: BillingNotificationKindsDependencies['billingAudienceRepository'];
  private readonly churchModuleRepository: BillingNotificationKindsDependencies['churchModuleRepository'];
  private readonly platformSettingsRepository: BillingNotificationKindsDependencies['platformSettingsRepository'];
  private readonly billingStanding: BillingNotificationKindsDependencies['billingStanding'];
  private readonly chargeRepository: BillingNotificationKindsDependencies['chargeRepository'];
  private readonly billNoticeRepository: BillingNotificationKindsDependencies['billNoticeRepository'];
  private readonly emailPreparer: BillingNotificationKindsDependencies['emailPreparer'];
  private readonly webBaseUrl: string;
  private readonly defaultLocale: BillingNotificationKindsDependencies['defaultLocale'];
  private readonly authorityManager: BillingNotificationKindsDependencies['authorityManager'];

  constructor({
    churchRepository,
    billingAudienceRepository,
    churchModuleRepository,
    platformSettingsRepository,
    billingStanding,
    chargeRepository,
    billNoticeRepository,
    emailPreparer,
    defaultLocale,
    webBaseUrl,
    authorityManager,
  }: BillingNotificationKindsDependencies) {
    this.churchRepository = churchRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.billingStanding = billingStanding;
    this.chargeRepository = chargeRepository;
    this.billNoticeRepository = billNoticeRepository;
    this.emailPreparer = emailPreparer;
    this.defaultLocale = defaultLocale;
    this.authorityManager = authorityManager;
    this.webBaseUrl = webBaseUrl;
  }

  notificationKinds(): NotificationKindHandler<ChurchRecipient>[] {
    const trialEnding: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'trial_ending'>,
      TrialEndingDeliveryFacts
    > = {
      kind: 'trial_ending',
      dataSchema: billingNotificationRequestDataSchemas.trial_ending,
      factsSchema: billingNotificationDeliveryFactsSchemas.trial_ending,
      loadFacts: async ({ to, data }) => {
        const church = await this.churchRepository.getById({
          id: to.churchId,
        });
        return withQueuedIdentity({
          resolved: {
            module: data.module,
            lastDay: data.lastDay,
            daysBefore: data.daysBefore,
            priceReais: data.priceReais,
            churchName: church.name,
            opensModules: await this.opensModules({ to }),
          },
          data,
        });
      },
      email: ({ data, address }) => ({
        kind: 'billing.trial-ending',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        module: data.module,
        lastDay: data.lastDay,
        daysBefore: data.daysBefore,
        priceReais: data.priceReais,
        actionUrl: data.opensModules ? this.modulesUrl(address) : null,
      }),
      inbox: ({ data }) => ({
        kind: 'trial_ending',
        data: trialEndingNotificationDataSchema.parse(data),
      }),
    };

    // Bell only: an automatic turn-off's email is its own kind, to the Owner and Finance.
    const moduleTurnedOff: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'module_turned_off'>,
      ModuleTurnedOffDeliveryFacts
    > = {
      kind: 'module_turned_off',
      dataSchema: billingNotificationRequestDataSchemas.module_turned_off,
      factsSchema: billingNotificationDeliveryFactsSchemas.module_turned_off,
      rereadsFacts: true,
      loadFacts: async ({ to, data }) => {
        const audience = await this.audienceNow({
          to,
          audience: data.audience,
        });
        if (!audience) return { status: 'gone' };
        const { priceReais, ...withoutPrice } = data;
        return {
          status: 'loaded',
          facts: audience === 'billing' ? data : { ...withoutPrice, audience },
        };
      },
      inbox: ({ data }) => ({
        kind: 'module_turned_off',
        data: moduleTurnedOffNotificationDataSchema.parse(data),
      }),
    };

    const courtesyEnding: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'courtesy_ending'>,
      CourtesyEndingDeliveryFacts
    > = {
      kind: 'courtesy_ending',
      dataSchema: billingNotificationRequestDataSchemas.courtesy_ending,
      factsSchema: billingNotificationDeliveryFactsSchemas.courtesy_ending,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.courtesy-ending',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        until: data.until,
        firstBillOn: data.firstBillOn,
        modules: data.modules,
        hasBillingProfile: data.hasBillingProfile,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'courtesy_ending',
        data: courtesyEndingNotificationDataSchema.parse(data),
      }),
    };

    const rangeApproaching: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'member_range_approaching'>,
      MemberRangeApproachingDeliveryFacts
    > = {
      kind: 'member_range_approaching',
      dataSchema:
        billingNotificationRequestDataSchemas.member_range_approaching,
      factsSchema:
        billingNotificationDeliveryFactsSchemas.member_range_approaching,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.member-range-approaching',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        memberCount: data.memberCount,
        nextRange: data.nextRange,
        modules: data.modules,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'member_range_approaching',
        data: memberRangeApproachingNotificationDataSchema.parse(data),
      }),
    };

    const rangeCrossed: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'member_range_crossed'>,
      MemberRangeCrossedDeliveryFacts
    > = {
      kind: 'member_range_crossed',
      dataSchema: billingNotificationRequestDataSchemas.member_range_crossed,
      factsSchema: billingNotificationDeliveryFactsSchemas.member_range_crossed,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.member-range-crossed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        memberCount: data.memberCount,
        memberRange: data.memberRange,
        previousRange: data.previousRange,
        modules: data.modules,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'member_range_crossed',
        data: memberRangeCrossedNotificationDataSchema.parse(data),
      }),
    };

    const priceChange: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'price_change'>,
      PriceChangeDeliveryFacts
    > = {
      kind: 'price_change',
      dataSchema: billingNotificationRequestDataSchemas.price_change,
      factsSchema: billingNotificationDeliveryFactsSchemas.price_change,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.price-change',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        module: data.module,
        memberRange: data.memberRange,
        priceReais: data.priceReais,
        previousPriceReais: data.previousPriceReais,
        firstBillOn: data.firstBillOn,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'price_change',
        data: priceChangeNotificationDataSchema.parse(data),
      }),
    };

    // The Owner's alone: only the Owner accepts the Terms.
    const termsVersion: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'terms_version'>,
      TermsVersionDeliveryFacts
    > = {
      kind: 'terms_version',
      dataSchema: billingNotificationRequestDataSchemas.terms_version,
      factsSchema: billingNotificationDeliveryFactsSchemas.terms_version,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.terms-version',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        version: data.version,
        effectiveFrom: data.effectiveFrom,
        churchTimezone: data.churchTimezone,
        moment: data.moment,
        actionUrl: this.modulesUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'terms_version',
        data: termsVersionNotificationDataSchema.parse(data),
      }),
    };

    // Money events (spec #1551 section 9): to the Owner and Finance, never Admins.
    const billIssued: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'bill_issued'>,
      BillIssuedDeliveryFacts
    > = {
      kind: 'bill_issued',
      dataSchema: billingNotificationRequestDataSchemas.bill_issued,
      factsSchema: billingNotificationDeliveryFactsSchemas.bill_issued,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.bill-issued',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        toBillingEmail: false,
        amountCentavos: data.amountCentavos,
        month: data.month,
        dueOn: data.dueOn,
        link: data.link,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'bill_issued',
        data: billIssuedNotificationDataSchema.parse(data),
      }),
    };

    // Bell only to members; the Billing Profile's email gets its Transactional email.
    const paymentConfirmed: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'payment_confirmed'>,
      PaymentConfirmedDeliveryFacts
    > = {
      kind: 'payment_confirmed',
      dataSchema: billingNotificationRequestDataSchemas.payment_confirmed,
      factsSchema: billingNotificationDeliveryFactsSchemas.payment_confirmed,
      loadFacts: async ({ data }) => ({ status: 'loaded', facts: data }),
      inbox: ({ data }) => ({
        kind: 'payment_confirmed',
        data: paymentConfirmedNotificationDataSchema.parse(data),
      }),
    };

    const paymentAttemptFailed: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'payment_attempt_failed'>,
      PaymentAttemptFailedDeliveryFacts
    > = {
      kind: 'payment_attempt_failed',
      dataSchema: billingNotificationRequestDataSchemas.payment_attempt_failed,
      factsSchema:
        billingNotificationDeliveryFactsSchemas.payment_attempt_failed,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.payment-attempt-failed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        toBillingEmail: false,
        amountCentavos: data.amountCentavos,
        attemptedOn: data.attemptedOn,
        nextAttemptOn: data.nextAttemptOn,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'payment_attempt_failed',
        data: paymentAttemptFailedNotificationDataSchema.parse(data),
      }),
    };

    // Pix Automático's three (spec #1551 section 8): each a bell and an email.
    const pixAutomaticUnavailable: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'pix_automatic_unavailable'>,
      PixAutomaticUnavailableDeliveryFacts
    > = {
      kind: 'pix_automatic_unavailable',
      dataSchema:
        billingNotificationRequestDataSchemas.pix_automatic_unavailable,
      factsSchema:
        billingNotificationDeliveryFactsSchemas.pix_automatic_unavailable,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.pix-automatic-unavailable',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        dueOn: data.dueOn,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'pix_automatic_unavailable',
        data: pixAutomaticUnavailableNotificationDataSchema.parse(data),
      }),
    };

    const paymentMethodStopped: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'payment_method_stopped'>,
      PaymentMethodStoppedDeliveryFacts
    > = {
      kind: 'payment_method_stopped',
      dataSchema: billingNotificationRequestDataSchemas.payment_method_stopped,
      factsSchema:
        billingNotificationDeliveryFactsSchemas.payment_method_stopped,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.payment-method-stopped',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        method: data.method,
        reason: data.reason,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'payment_method_stopped',
        data: paymentMethodStoppedNotificationDataSchema.parse(data),
      }),
    };

    // The new Owner's alone, after an Ownership Transfer.
    const paymentMethodOnFile: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'payment_method_on_file'>,
      PaymentMethodOnFileDeliveryFacts
    > = {
      kind: 'payment_method_on_file',
      dataSchema: billingNotificationRequestDataSchemas.payment_method_on_file,
      factsSchema:
        billingNotificationDeliveryFactsSchemas.payment_method_on_file,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.payment-method-on-file',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        method: data.method,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'payment_method_on_file',
        data: paymentMethodOnFileNotificationDataSchema.parse(data),
      }),
    };

    // The Grace Period's notices (spec #1552, section 11): bell and email.
    const billOverdue: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'bill_overdue'>,
      BillOverdueDeliveryFacts
    > = {
      kind: 'bill_overdue',
      dataSchema: billingNotificationRequestDataSchemas.bill_overdue,
      factsSchema: billingNotificationDeliveryFactsSchemas.bill_overdue,
      rereadsFacts: true,
      loadFacts: async ({ to, data }) => {
        const { billId, lockOn } = data;
        const [churchName, lockOnNow] = await Promise.all([
          this.churchNameOf(to),
          this.lockOnNow({ churchId: to.churchId, billId, lockOn }),
        ]);
        return withQueuedIdentity({
          resolved: { ...data, churchName, lockOn: lockOnNow },
          data,
        });
      },
      email: ({ data, address }) => ({
        kind: 'billing.bill-overdue',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        toBillingEmail: false,
        amountCentavos: data.amountCentavos,
        month: data.month,
        dueOn: data.dueOn,
        stage: data.stage,
        lockOn: data.lockOn,
        nothingToLock: data.nothingToLock,
        hasPayer: data.hasPayer,
        actionUrl: this.billingUrl(address),
      }),
      rewordInbox: (input) => this.overdueNoticesNow(input),
      needsAction: async (input) =>
        (await this.overdueNoticesNow(input)).map(
          ({ payload }) =>
            billOverdueInboxDataSchema.parse(payload.data).toPay !== undefined,
        ),
      inbox: ({ data }) => ({
        kind: 'bill_overdue',
        data: billOverdueNotificationDataSchema.parse(data),
      }),
    };

    const billReopened: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'bill_reopened'>,
      BillReopenedDeliveryFacts
    > = {
      kind: 'bill_reopened',
      dataSchema: billingNotificationRequestDataSchemas.bill_reopened,
      factsSchema: billingNotificationDeliveryFactsSchemas.bill_reopened,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.bill-reopened',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        toBillingEmail: false,
        amountCentavos: data.amountCentavos,
        month: data.month,
        nothingToLock: data.nothingToLock,
        hasPayer: data.hasPayer,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'bill_reopened',
        data: billReopenedNotificationDataSchema.parse(data),
      }),
    };

    const debtStillOwed: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'debt_still_owed'>,
      DebtStillOwedDeliveryFacts
    > = {
      kind: 'debt_still_owed',
      dataSchema: billingNotificationRequestDataSchemas.debt_still_owed,
      factsSchema: billingNotificationDeliveryFactsSchemas.debt_still_owed,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.debt-still-owed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        toBillingEmail: false,
        amountCentavos: data.amountCentavos,
        hasPayer: data.hasPayer,
        actionUrl: this.billingUrl(address),
      }),
      inbox: ({ data }) => ({
        kind: 'debt_still_owed',
        data: debtStillOwedNotificationDataSchema.parse(data),
      }),
    };

    // The Lock's bells (spec #1552, section 11): Owner and Finance, and the managers' copy.
    const lockApplied: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'billing_lock_applied'>,
      BillingLockAppliedDeliveryFacts
    > = {
      kind: 'billing_lock_applied',
      dataSchema: billingNotificationRequestDataSchemas.billing_lock_applied,
      factsSchema: billingNotificationDeliveryFactsSchemas.billing_lock_applied,
      rereadsFacts: true,
      loadFacts: async ({ to, data }) => {
        const audience = await this.audienceNow({
          to,
          audience: data.audience,
        });
        return audience
          ? { status: 'loaded', facts: { ...data, audience } }
          : { status: 'gone' };
      },
      inbox: ({ data }) => ({
        kind: 'billing_lock_applied',
        data: billingLockAppliedNotificationDataSchema.parse(data),
      }),
    };

    // The Owner and Finance's email beside their Lock bell.
    const lockAppliedEmail: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'billing_lock_applied_email'>,
      BillingLockAppliedEmailDeliveryFacts
    > = {
      kind: 'billing_lock_applied_email',
      dataSchema:
        billingNotificationRequestDataSchemas.billing_lock_applied_email,
      factsSchema:
        billingNotificationDeliveryFactsSchemas.billing_lock_applied_email,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.lock-applied',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        lockedAt: data.lockedAt,
        churchTimezone: data.churchTimezone,
        actionUrl: this.billingUrl(address),
      }),
    };

    // Bell only: a Waiver can unlock too, so it never says a payment was confirmed.
    const unlocked: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'billing_unlocked'>,
      BillingUnlockedDeliveryFacts
    > = {
      kind: 'billing_unlocked',
      dataSchema: billingNotificationRequestDataSchemas.billing_unlocked,
      factsSchema: billingNotificationDeliveryFactsSchemas.billing_unlocked,
      loadFacts: async ({ data }) => ({ status: 'loaded', facts: data }),
      inbox: ({ data }) => ({
        kind: 'billing_unlocked',
        data: billingUnlockedNotificationDataSchema.parse(data),
      }),
    };

    // Bell only, no email: the Waiver is no money event (#1554 section 5).
    const waived: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'bill_waived'>,
      BillWaivedDeliveryFacts
    > = {
      kind: 'bill_waived',
      dataSchema: billingNotificationRequestDataSchemas.bill_waived,
      factsSchema: billingNotificationDeliveryFactsSchemas.bill_waived,
      loadFacts: async ({ data }) => ({ status: 'loaded', facts: data }),
      inbox: ({ data }) => ({
        kind: 'bill_waived',
        data: billWaivedNotificationDataSchema.parse(data),
      }),
    };

    // The Owner and Finance's email beside the automatic turn-off's bell.
    const turnedOffAutomaticallyEmail: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'module_turned_off_automatically_email'>,
      ModuleTurnedOffAutomaticallyEmailDeliveryFacts
    > = {
      kind: 'module_turned_off_automatically_email',
      dataSchema:
        billingNotificationRequestDataSchemas.module_turned_off_automatically_email,
      factsSchema:
        billingNotificationDeliveryFactsSchemas.module_turned_off_automatically_email,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: { ...data, churchName: await this.churchNameOf(to) },
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'billing.module-turned-off-automatically',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        module: data.module,
        appliedAt: data.appliedAt,
        churchTimezone: data.churchTimezone,
        priceReais: data.priceReais,
        actionUrl: this.billingUrl(address),
      }),
    };

    // Not asked: the Module and Lock bells also reach managers, so their facts
    // answer who gets which copy; the Terms and method-on-file kinds go to the
    // Owner alone.
    const toWhoSeesBills = [
      trialEnding,
      courtesyEnding,
      rangeApproaching,
      rangeCrossed,
      priceChange,
      this.retentionWarningKind({ warning: 'first' }),
      this.retentionWarningKind({ warning: 'last' }),
      billIssued,
      paymentConfirmed,
      paymentAttemptFailed,
      pixAutomaticUnavailable,
      paymentMethodStopped,
      lockAppliedEmail,
      waived,
      turnedOffAutomaticallyEmail,
      unlocked,
    ].map((handler) => this.toWhoSeesBills({ handler }));
    const whileOverdue = [billOverdue, billReopened, debtStillOwed].map(
      (handler) =>
        this.whileOverdue({ handler: this.toWhoSeesBills({ handler }) }),
    );
    return [
      ...toWhoSeesBills,
      ...whileOverdue,
      moduleTurnedOff,
      termsVersion,
      paymentMethodOnFile,
      lockApplied,
    ];
  }

  /** Whether the recipient may open Módulos, so gets its button. */
  private async opensModules({ to }: RecipientInput): Promise<boolean> {
    const { churchId, userId } = to;
    const { allowed } = await this.authorityManager.decidePermission({
      churchId,
      userId,
      question: { permission: 'core:modules.view', record: { churchId } },
    });
    return allowed;
  }

  /** The copy the recipient may still read; null for none (#1913). */
  private async audienceNow({
    to,
    audience,
  }: AudienceOfInput): Promise<AudienceBellData['audience'] | null> {
    const { churchId, userId } = to;
    if (audience === 'billing') {
      const seesBills = await this.authorityManager.decidePermission({
        churchId,
        userId,
        question: { permission: 'billing:bills.view', record: { churchId } },
      });
      if (seesBills.allowed) return 'billing';
    }
    const managesModules = await this.authorityManager.decidePermission({
      churchId,
      userId,
      question: { permission: 'core:modules.change', record: { churchId } },
    });
    return managesModules.allowed ? 'manager' : null;
  }

  /** Delivered only while the recipient may see the Church's bills. */
  private toWhoSeesBills({
    handler,
  }: WrapHandlerInput): NotificationKindHandler<ChurchRecipient> {
    return {
      ...handler,
      isStillWanted: async ({ to }) => {
        const { churchId, userId } = to;
        const { allowed } = await this.authorityManager.decidePermission({
          churchId,
          userId,
          question: { permission: 'billing:bills.view', record: { churchId } },
        });
        return allowed;
      },
    };
  }

  /**
   * A late notice goes only while the Church is late: one queued before
   * billing went off says what no longer holds (#1912).
   */
  private whileOverdue({
    handler,
  }: WrapHandlerInput): NotificationKindHandler<ChurchRecipient> {
    return {
      ...handler,
      isStillWanted: async ({ to }) =>
        ((await handler.isStillWanted?.({ to })) ?? true) &&
        (await this.billingStanding.hasOverdueBill({
          churchId: to.churchId,
          at: now(),
        })),
    };
  }

  emailMessageKinds(): EmailMessageHandler<OutboxMessage>[] {
    // Rendered once, in the Church's language, from the facts frozen when queued.
    const transactional: EmailMessageHandler<BillingTransactionalOutboxMessage> =
      {
        kind: BILLING_TRANSACTIONAL_KIND,
        load: async ({ message }) => {
          const parsed = billingTransactionalPayloadSchema.safeParse(
            message.payload,
          );
          if (!parsed.success) {
            return { status: 'refused', reason: 'Unreadable billing email' };
          }
          const payload = parsed.data;
          const fate = await this.transactionalFate({ message, payload });
          if (fate === 'settled') return { status: 'gone' };
          if (fate === 'old-link') {
            return {
              status: 'gone',
              settle: ({ tx }) =>
                this.replaceTransactional({ message, payload, tx }),
            };
          }
          return {
            status: 'ready',
            prepare: async () => {
              const churchId = message.scopeId;
              const churchName = await this.churchNameOf({ churchId });
              const toSend =
                payload.notice === 'bill-overdue'
                  ? {
                      ...payload,
                      lockOn: await this.lockOnNow({ churchId, ...payload }),
                    }
                  : payload;
              return {
                status: 'prepared',
                email: this.emailPreparer.prepare({
                  payload: this.transactionalEmailOf({
                    payload: toSend,
                    churchName,
                  }),
                  locale: recipientLocale({
                    recipient: { email: payload.to },
                    defaultLocale: this.defaultLocale,
                  }),
                }),
              };
            },
          };
        },
      };
    return [transactional] as EmailMessageHandler<OutboxMessage>[];
  }

  /**
   * Whether the email still says what is true: a Bill no longer unpaid is owed
   * nothing but its Payment confirmed, and a link must be of the charge payable
   * now. An overdue notice goes only while the Church is late (#1912). A row
   * that doesn't say whose its link is counts as an old one.
   */
  private async transactionalFate({
    message,
    payload,
  }: TransactionalFateInput): Promise<TransactionalFate> {
    if (payload.notice === 'payment-confirmed') return 'send';
    const { billId } = payload;
    const bill = await this.chargeRepository.findChurchBill({
      churchId: message.scopeId,
      billId,
    });
    if (bill?.status !== 'unpaid') return 'settled';
    if (payload.notice === 'bill-overdue') {
      const isLate = await this.billingStanding.hasOverdueBill({
        churchId: message.scopeId,
        at: now(),
      });
      return isLate ? 'send' : 'settled';
    }
    if (payload.paymentUrl === null) return 'send';
    const payable = await this.chargeRepository.findPayableCharge({ billId });
    return payable !== null && payable.reference === payload.chargeReference
      ? 'send'
      : 'old-link';
  }

  /**
   * An email with an old link never goes; a Bill still owed keeps its email.
   * Bill issued is owed again, so its job sends one with the working link.
   * A failed attempt's goes again without a button: no provider call here.
   * Decided again under the Bill's lock.
   */
  private async replaceTransactional({
    message,
    payload,
    tx,
  }: ReplaceTransactionalInput): Promise<void> {
    const { billId } = payload;
    const bill = await this.billNoticeRepository.lockBillNotice({ billId, tx });
    if (bill?.status !== 'unpaid') return;
    if (payload.notice === 'bill-issued') {
      await this.billNoticeRepository.clearIssuedEmailed({ billId, tx });
    }
    if (payload.notice === 'payment-attempt-failed') {
      await this.billNoticeRepository.enqueueTransactionalEmail({
        churchId: message.scopeId,
        payload: { ...payload, paymentUrl: null, chargeReference: null },
        tx,
      });
    }
  }

  /** The Transactional email's payload: no first name, the billing email's footer. */
  private transactionalEmailOf({
    payload,
    churchName,
  }: TransactionalEmailOfInput): TransactionalEmail {
    const base = {
      to: payload.to,
      churchName,
      churchLogoUrl: payload.churchLogoUrl,
      churchAccent: payload.churchAccent,
      recipientFirstName: '',
      toBillingEmail: true,
      amountCentavos: payload.amountCentavos,
    };
    switch (payload.notice) {
      case 'bill-issued':
        return {
          ...base,
          kind: 'billing.bill-issued',
          month: payload.month,
          dueOn: payload.dueOn,
          link: payload.link,
          actionUrl: payload.paymentUrl,
        };
      case 'payment-confirmed':
        return {
          ...base,
          kind: 'billing.payment-confirmed',
          month: payload.month,
          paidOn: payload.paidOn,
          invoice: payload.invoice ?? null,
          actionUrl: payload.invoiceUrl ?? null,
        };
      case 'payment-attempt-failed':
        return {
          ...base,
          kind: 'billing.payment-attempt-failed',
          attemptedOn: payload.attemptedOn,
          nextAttemptOn: payload.nextAttemptOn,
          actionUrl: payload.paymentUrl,
        };
      case 'bill-overdue':
        return {
          ...base,
          kind: 'billing.bill-overdue',
          month: payload.month,
          dueOn: payload.dueOn,
          stage: payload.stage,
          lockOn: payload.lockOn,
          nothingToLock: payload.nothingToLock,
          hasPayer: payload.hasPayer,
          // No provider page: the email says the link is in the Bill issued email.
          actionUrl: null,
        };
    }
  }

  /**
   * A retention warning (spec #1555): bell and email to the Owner and Finance.
   * The Owner's bell, once stored, asks Core to mark it counted, in the same
   * transaction; no other copy counts. Its day and overdue line are read as it
   * is delivered, and nothing goes for a time off that ended (#1913).
   */
  private retentionWarningKind({
    warning,
  }: RetentionWarningKindInput): NotificationKindHandler<
    ChurchRecipient,
    BillingNotificationRequestDataOf<'module_data_deletion_soon'>,
    ModuleDataDeletionDeliveryFacts
  > {
    const kind = RETENTION_WARNING_KINDS[warning];
    return {
      kind,
      dataSchema: billingNotificationRequestDataSchemas[kind],
      factsSchema: billingNotificationDeliveryFactsSchemas[kind],
      rereadsFacts: true,
      loadFacts: async ({ to, data }) => {
        const warned = await this.retentionWarningNow({ to, data, warning });
        if (!warned) return { status: 'gone' };
        const opensModules = await this.opensModules({ to });
        const resolved = { ...data, ...warned, opensModules };
        return withQueuedIdentity({ resolved, data });
      },
      email: ({ data, address }) => ({
        kind: 'billing.module-data-deletion',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        module: data.module,
        warning,
        deletionOn: data.deletionOn,
        hasOverdueBill: data.hasOverdueBill,
        actionUrl: data.opensModules ? this.modulesUrl(address) : null,
      }),
      inbox: ({ data }) => ({
        kind,
        data: moduleDataDeletionNotificationDataSchema.parse(data),
      }),
      onInboxStored: async ({ notification, at, tx }) => {
        const churchId = ChurchId.from(notification.scopeId);
        const owners = await this.billingAudienceRepository.listOwners({
          churchId,
          tx,
        });
        if (!owners.some((owner) => owner === notification.recipientId)) {
          return;
        }
        const { module, offSince, queuedAt } =
          moduleDataDeletionNotificationDataSchema.parse(
            notification.payload.data,
          );
        await this.churchModuleRepository.saveRetentionWarningCounted({
          churchId,
          module,
          offSince,
          queuedAt,
          warning,
          at,
          tx,
        });
      },
    };
  }

  /** The warning as it is true now; null once it must not be delivered. */
  private async retentionWarningNow({
    to: { churchId },
    data: { module, offSince, queuedAt },
    warning,
  }: RetentionWarningNowInput): Promise<RetentionWarningNow | null> {
    const at = now();
    const [church, records, settings] = await Promise.all([
      this.churchRepository.getById({ id: churchId }),
      this.churchModuleRepository.list({ churchId }),
      this.platformSettingsRepository.findModuleRetentionSettings({}),
    ]);
    // An invalid period is reported by the retention job, not here.
    const { months } = parseRetentionMonths({ stored: settings.months });
    const deletionOn = retentionWarningDay({
      record: records.find((record) => record.module === module) ?? null,
      warning,
      offSince,
      queuedAt,
      months,
      timeZone: church.timezone,
      at,
    });
    if (!deletionOn) return null;
    const hasOverdueBill = await this.billingStanding.hasOverdueBill({
      churchId,
      at,
    });
    return { churchName: church.name, deletionOn, hasOverdueBill };
  }

  /**
   * The Lock day an overdue notice names, as it is delivered (#1918): the one
   * the banner and the ruler show, so a late copy names no day that passed.
   */
  private async lockOnNow({
    churchId,
    billId,
    lockOn,
  }: LockOnNowInput): Promise<CalendarDay | null> {
    if (lockOn === null) return null;
    const { overdueBills } = await this.billingStanding.getStanding({
      churchId,
      // An invalid Grace Period is reported by the Grace Period's job, not here.
      logError: () => undefined,
    });
    const overdue = overdueBills.find((bill) => bill.billId === billId);
    return overdue?.lockOn ?? lockOn;
  }

  /**
   * A Church's overdue notices as they read now (#2036): what paying still
   * does, with the banner's own dates. One about a Bill no longer late, or
   * read by who may no longer see the bills, stays as stored.
   */
  private async overdueNoticesNow({
    owner: { churchId, userId },
    notices,
  }: InboxPageInput<ChurchRecipient>): Promise<Notification[]> {
    const { allowed } = await this.authorityManager.decidePermission({
      churchId,
      userId,
      question: { permission: 'billing:bills.view', record: { churchId } },
    });
    if (!allowed) return notices;
    const { overdueBills, nothingToLock } =
      await this.billingStanding.getStanding({
        churchId,
        // An invalid Grace Period is reported by the Grace Period's job, not here.
        logError: () => undefined,
      });
    if (overdueBills.length === 0) return notices;
    const [church, modules] = await Promise.all([
      this.churchRepository.getById({ id: churchId }),
      this.churchModuleRepository.list({ churchId }),
    ]);
    const churchToday = today({ instant: now(), timeZone: church.timezone });
    const locked = modules.some(
      ({ isOn, lockedSince }) => isOn && lockedSince !== null,
    );
    return notices.map((notice) => {
      const data = billOverdueNotificationDataSchema.parse(notice.payload.data);
      const overdue = overdueBills.find(({ billId }) => billId === data.billId);
      if (!overdue) return notice;
      const { hasPayer, lockOn } = overdue;
      const lockAhead =
        !nothingToLock &&
        !locked &&
        compareCalendarDays({ left: lockOn, right: churchToday }) > 0;
      const { recipientId, scopeId, sourceOutboxId, readAt } = notice;
      return new Notification({
        props: {
          kind: notice.payload.kind,
          data: {
            ...data,
            nothingToLock,
            hasPayer,
            // A copy that names the Lock day names the one the banner shows.
            lockOn: data.lockOn && lockOn,
            toPay: {
              by: lockAhead ? addCalendarDays({ day: lockOn, days: -1 }) : null,
              locked,
              hasOthers: overdueBills.length > 1,
            },
          },
          recipientId,
          scopeId,
          sourceOutboxId,
          readAt,
        },
        id: notice.id,
        createdAt: notice.createdAt,
      });
    });
  }

  /** Faturamento, where the Owner and Finance pay: their money emails' button. */
  private billingUrl({ churchId }: ChurchPageUrlInput): string {
    return webLink({ baseUrl: this.webBaseUrl, path: BILLING_PATH, churchId });
  }

  /** Módulos, where a Module is turned on or off and the Terms accepted. */
  private modulesUrl({ churchId }: ChurchPageUrlInput): string {
    return webLink({ baseUrl: this.webBaseUrl, path: MODULES_PATH, churchId });
  }

  /** The Church's name, read at delivery. */
  private async churchNameOf({ churchId }: ChurchNameOfInput): Promise<string> {
    const church = await this.churchRepository.getById({ id: churchId });
    return church.name;
  }
}
