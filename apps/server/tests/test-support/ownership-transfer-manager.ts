import { appConfig } from '@church/app-config';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';
import { DbOwnershipTransferManager } from '@/modules/core/application/db-ownership-transfer-manager';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleOwnershipTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-ownership-transfer.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

interface TestOwnershipTransferManagerInput {
  db: AnyDrizzleDb;
  authorityManager: IAuthorityManager;
}

/** The manager as the composition root builds it, over a test's own database. */
export function testOwnershipTransferManager({
  db,
  authorityManager,
}: TestOwnershipTransferManagerInput): DbOwnershipTransferManager {
  return new DbOwnershipTransferManager({
    authorityManager,
    churchRepository: new DrizzleChurchRepository({ db }),
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    ownershipTransferRepository: new DrizzleOwnershipTransferRepository({ db }),
    platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
      db,
    }),
    operatorActions: new DrizzleOperatorActionRepository(),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    notifications: new ChurchNotifications({
      outboxRepository: new DrizzleOutboxRepository({ db }),
      churchIdentity: new DbChurchIdentitySnapshotter({
        churchRepository: new DrizzleChurchRepository({ db }),
        objectStorage: new InMemoryObjectStorage(),
      }),
      schemas: coreNotificationRequestDataSchemas,
      namedFields: notificationNamedFields,
    }),
    config: appConfig,
  });
}
