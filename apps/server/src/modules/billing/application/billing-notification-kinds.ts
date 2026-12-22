import {
  type BillingNotificationRequestDataOf,
  billingNotificationDeliveryFactsSchemas,
  billingNotificationRequestDataSchemas,
  type ModuleTurnedOffDeliveryFacts,
  moduleTurnedOffNotificationDataSchema,
  type TrialEndingDeliveryFacts,
  trialEndingNotificationDataSchema,
} from '../domain/billing-notification-kinds';
import type {
  BillingNotificationKindsDependencies,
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

    return [trialEnding, moduleTurnedOff];
  }
}
