import { appConfig } from '@church/app-config';
import { DbOwnershipTransferManager } from '@/modules/core/application/db-ownership-transfer-manager';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleOwnershipTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-ownership-transfer.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';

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
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    ownershipTransferRepository: new DrizzleOwnershipTransferRepository({ db }),
    platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
      db,
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    config: appConfig,
  });
}
