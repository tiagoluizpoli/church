import {
  type BillIssuedDeliveryFacts,
  type BillingNotificationRequestDataOf,
  billIssuedNotificationDataSchema,
  billingNotificationDeliveryFactsSchemas,
  billingNotificationRequestDataSchemas,
  type MemberRangeApproachingDeliveryFacts,
  type MemberRangeCrossedDeliveryFacts,
  type ModuleTurnedOffDeliveryFacts,
  memberRangeApproachingNotificationDataSchema,
  memberRangeCrossedNotificationDataSchema,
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
  BillingNotificationKindsDependencies,
  ChurchNameOfInput,
  IBillingNotificationKinds,
  ToWhoSeesBillsInput,
  TransactionalEmail,
  TransactionalEmailOfInput,
} from '../domain/contracts/application/billing-notification-kinds';
import type { BillingPermissionQuestion } from '../domain/permissions/billing-access';
import { withQueuedIdentity } from '@/modules/core/application/queued-church-identity';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  EmailMessageHandler,
  NotificationKindHandler,
} from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { EmailPreparer } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type {
  BillingTransactionalOutboxMessage,
  OutboxMessage,
} from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import { recipientLocale } from '@/modules/core/domain/services/notifications/recipient-locale';
import { webLink } from '@/modules/core/domain/services/notifications/web-link';

/** Faturamento in the web app. */
const BILLING_PATH = '/app/billing';

/**
 * Billing's notification kinds (spec #1550, section 8, and #1551, section 9),
 * and its Transactional emails to the Billing Profile's email. Every billing kind
 * is sent whatever a Module's state; those queued for the Owner and Finance
 * answer "is this still wanted?" with whether the person may still see the
 * bills (section 9), so a former Finance holder is told nothing. The
 * Module and Terms kinds link nowhere: Finance can't open Módulos. The money
 * kinds open Faturamento, which the Owner and Finance can.
 */
export class BillingNotificationKinds implements IBillingNotificationKinds {
  private readonly churchRepository: ChurchRepository;
  private readonly emailPreparer: EmailPreparer;
  /** Faturamento, where the Owner and Finance pay: their money emails' button. */
  private readonly billingUrl: string;
  private readonly defaultLocale: BillingNotificationKindsDependencies['defaultLocale'];
  private readonly authorityManager: Pick<
    IAuthorityManager<BillingPermissionQuestion>,
    'decidePermission'
  >;

  constructor({
    churchRepository,
    emailPreparer,
    defaultLocale,
    webBaseUrl,
    authorityManager,
  }: BillingNotificationKindsDependencies) {
    this.churchRepository = churchRepository;
    this.emailPreparer = emailPreparer;
    this.defaultLocale = defaultLocale;
    this.authorityManager = authorityManager;
    this.billingUrl = webLink({ baseUrl: webBaseUrl, path: BILLING_PATH });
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
      }),
      inbox: ({ data }) => ({
        kind: 'trial_ending',
        data: trialEndingNotificationDataSchema.parse(data),
      }),
    };

    // Bell only: the person asked for it, so no email.
    const moduleTurnedOff: NotificationKindHandler<
      ChurchRecipient,
      BillingNotificationRequestDataOf<'module_turned_off'>,
      ModuleTurnedOffDeliveryFacts
    > = {
      kind: 'module_turned_off',
      dataSchema: billingNotificationRequestDataSchemas.module_turned_off,
      factsSchema: billingNotificationDeliveryFactsSchemas.module_turned_off,
      loadFacts: async ({ data }) => ({ status: 'loaded', facts: data }),
      inbox: ({ data }) => ({
        kind: 'module_turned_off',
        data: moduleTurnedOffNotificationDataSchema.parse(data),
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
        actionUrl: this.billingUrl,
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
        actionUrl: this.billingUrl,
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
      }),
      inbox: ({ data }) => ({
        kind: 'payment_method_on_file',
        data: paymentMethodOnFileNotificationDataSchema.parse(data),
      }),
    };

    // Not asked: the Module kind also reaches managers, the Terms and
    // method-on-file kinds go to the Owner alone.
    const toWhoSeesBills = [
      trialEnding,
      rangeApproaching,
      rangeCrossed,
      priceChange,
      billIssued,
      paymentConfirmed,
      paymentAttemptFailed,
      pixAutomaticUnavailable,
      paymentMethodStopped,
    ].map((handler) => this.toWhoSeesBills({ handler }));
    return [
      ...toWhoSeesBills,
      moduleTurnedOff,
      termsVersion,
      paymentMethodOnFile,
    ];
  }

  /** Delivered only while the recipient may see the Church's bills. */
  private toWhoSeesBills({
    handler,
  }: ToWhoSeesBillsInput): NotificationKindHandler<ChurchRecipient> {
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
          return {
            status: 'ready',
            prepare: async () => {
              const churchName = await this.churchNameOf({
                churchId: message.scopeId,
              });
              return {
                status: 'prepared',
                email: this.emailPreparer.prepare({
                  payload: this.transactionalEmailOf({ payload, churchName }),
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
        };
      case 'payment-attempt-failed':
        return {
          ...base,
          kind: 'billing.payment-attempt-failed',
          attemptedOn: payload.attemptedOn,
          nextAttemptOn: payload.nextAttemptOn,
          actionUrl: payload.paymentUrl,
        };
    }
  }

  /** The Church's name, read at delivery. */
  private async churchNameOf({ churchId }: ChurchNameOfInput): Promise<string> {
    const church = await this.churchRepository.getById({ id: churchId });
    return church.name;
  }
}
