import {
  type BillingNotificationRequestDataOf,
  billingNotificationDeliveryFactsSchemas,
  billingNotificationRequestDataSchemas,
  type MemberRangeApproachingDeliveryFacts,
  type MemberRangeCrossedDeliveryFacts,
  type ModuleTurnedOffDeliveryFacts,
  memberRangeApproachingNotificationDataSchema,
  memberRangeCrossedNotificationDataSchema,
  moduleTurnedOffNotificationDataSchema,
  type PriceChangeDeliveryFacts,
  priceChangeNotificationDataSchema,
  type TermsVersionDeliveryFacts,
  type TrialEndingDeliveryFacts,
  termsVersionNotificationDataSchema,
  trialEndingNotificationDataSchema,
} from '../domain/billing-notification-kinds';
import type {
  BillingNotificationKindsDependencies,
  ChurchNameOfInput,
  IBillingNotificationKinds,
} from '../domain/contracts/application/billing-notification-kinds';
import { withQueuedIdentity } from '@/modules/core/application/queued-church-identity';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { NotificationKindHandler } from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';

/**
 * Billing's notification kinds (spec #1550, section 8). None answers "is this
 * still wanted?": every billing kind is sent whatever a Module's state. They
 * link nowhere: Finance can't open Módulos.
 */
export class BillingNotificationKinds implements IBillingNotificationKinds {
  private readonly churchRepository: ChurchRepository;

  constructor({ churchRepository }: BillingNotificationKindsDependencies) {
    this.churchRepository = churchRepository;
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

    return [
      trialEnding,
      moduleTurnedOff,
      rangeApproaching,
      rangeCrossed,
      priceChange,
      termsVersion,
    ];
  }

  /** The Church's name, read at delivery. */
  private async churchNameOf({ churchId }: ChurchNameOfInput): Promise<string> {
    const church = await this.churchRepository.getById({ id: churchId });
    return church.name;
  }
}
