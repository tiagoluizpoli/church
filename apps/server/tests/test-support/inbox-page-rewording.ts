import { NotificationKindRegistry } from '@/application/notification-kind-registry';
import { SchedulingNotificationFacts } from '@/application/scheduling-notification-facts';
import { SchedulingNotificationKinds } from '@/application/scheduling-notification-kinds';
import type { IInboxPageRewording } from '@/domain/contracts/application/notification-kind-registry';
import type { NotificationOwner } from '@/domain/entities/notification';
import {
  DrizzleAvailabilityCheckRepository,
  DrizzleChurchRepository,
  DrizzleCycleRepository,
  DrizzleMinistryRepository,
  DrizzlePlanningEventRepository,
} from '@/infrastructure/repositories';
import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';

/** For suites over a fake inbox: every notice reads as stored. */
export const passThroughInboxPage: IInboxPageRewording<NotificationOwner> = {
  rewordInboxPage: async ({ notices }) => notices,
};

interface SchedulingInboxPageInput {
  db: AnyDrizzleDb;
}

/** Scheduling's inbox rewording (the hidden-Event choice) over the database. */
export function schedulingInboxPage({
  db,
}: SchedulingInboxPageInput): IInboxPageRewording<NotificationOwner> {
  const schedulingFacts = new SchedulingNotificationFacts({
    churchRepository: new DrizzleChurchRepository({ db }),
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
    cycleRepository: new DrizzleCycleRepository({ db }),
    eventRepository: new DrizzlePlanningEventRepository({ db }),
    availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({ db }),
    webBaseUrl: 'https://app.test',
  });
  return new NotificationKindRegistry({
    notificationKinds: new SchedulingNotificationKinds({
      schedulingFacts,
      webBaseUrl: 'https://app.test',
    }).notificationKinds(),
    emailMessageKinds: [],
  });
}
