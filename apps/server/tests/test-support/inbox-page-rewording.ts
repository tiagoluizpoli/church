import { permissionCatalog } from '@/main/di/permission-catalog';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { NotificationKindRegistry } from '@/modules/core/application/notification-kind-registry';
import type {
  IInboxPageActions,
  IInboxPageRewording,
} from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type { NotificationOwner } from '@/modules/core/domain/entities/notification';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { SchedulingNotificationFacts } from '@/modules/scheduling/application/scheduling-notification-facts';
import { SchedulingNotificationKinds } from '@/modules/scheduling/application/scheduling-notification-kinds';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** For suites over a fake inbox: every notice reads as stored. */
export const passThroughInboxPage: IInboxPageRewording<NotificationOwner> = {
  rewordInboxPage: async ({ notices }) => notices,
};

interface SchedulingInboxPageInput {
  db: AnyDrizzleDb;
}

/** Scheduling's say on an inbox page (the hidden-Event choice, what is still open) over the database. */
export function schedulingInboxPage({
  db,
}: SchedulingInboxPageInput): IInboxPageRewording<NotificationOwner> &
  IInboxPageActions<NotificationOwner> {
  const ministryRepository = new DrizzleMinistryRepository({
    db,
    reviewAnswers: [],
  });
  const schedulingFacts = new SchedulingNotificationFacts({
    authorityManager: new DbAuthorityManager({
      actorRepository: new DrizzleAuthorityActorResolver({ db }),
      scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
      ministryRepository,
      permissionCatalog,
    }),
    churchRepository: new DrizzleChurchRepository({ db }),
    ministryRepository,
    cycleRepository: new DrizzleCycleRepository({ db }),
    eventRepository: new DrizzlePlanningEventRepository({ db }),
    availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({ db }),
    participationRepository: new DrizzleMinistryParticipationRepository({ db }),
    swapRequestRepository: new DrizzleSwapRequestRepository({ db }),
    ministrySchedulingSettingsRepository:
      new DrizzleMinistrySchedulingSettingsRepository({ db }),
    webBaseUrl: 'https://app.test',
  });
  return new NotificationKindRegistry({
    notificationKinds: new SchedulingNotificationKinds({
      churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
      schedulingFacts,
      webBaseUrl: 'https://app.test',
    }).notificationKinds(),
    emailMessageKinds: [],
  });
}
