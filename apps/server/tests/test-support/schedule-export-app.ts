import { TypstCliRenderer } from '@lunalabs/document-rendering';
import type { vi } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { ScheduleExportController } from '@/modules/scheduling/api/controllers/schedule-export-controller';
import { DbScheduleChangeReader } from '@/modules/scheduling/application/db-schedule-change-reader';
import { DbScheduleExportReader } from '@/modules/scheduling/application/db-schedule-export-reader';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleEventGroupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleScheduleExportRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-schedule-export.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import {
  TYPST_BINARY,
  TYPST_FONTS_DIR,
  TYPST_TEMPLATES_DIR,
  TYPST_VERSION,
} from '@/modules/scheduling/infrastructure/typst/typst-paths';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { schedulingTestDb } from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { TEST_RENDER_TIMEOUT_MS } from '@/tests/test-support/export-render';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

interface ScheduleExportAppInput {
  activeChurchResolver: { resolve: ReturnType<typeof vi.fn> };
}

/** The export routes over the scheduling test database, as the export suites mount them. */
export async function buildScheduleExportApp({
  activeChurchResolver,
}: ScheduleExportAppInput) {
  const db = schedulingTestDb;
  const app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new ScheduleExportController({
    scheduleExportReader: new DbScheduleExportReader({
      scheduleExportRepository: new DrizzleScheduleExportRepository({ db }),
      eventGroupRepository: new DrizzleEventGroupRepository({
        db,
        ministrySchedulingSettingsRepository:
          new DrizzleMinistrySchedulingSettingsRepository({ db }),
      }),
      scheduleChangeReader: new DbScheduleChangeReader({
        assignmentRepository: new DrizzleAssignmentRepository({ db }),
        participationRepository: new DrizzleMinistryParticipationRepository({
          db,
        }),
        roleRepository: new DrizzleRoleRepository({ db }),
        shiftRepository: new DrizzleShiftRepository({ db }),
      }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
      typstRenderer: new TypstCliRenderer({
        objectStorage: new InMemoryObjectStorage(),
        config: {
          binary: TYPST_BINARY,
          version: TYPST_VERSION,
          fontsDir: TYPST_FONTS_DIR,
          templatesDir: TYPST_TEMPLATES_DIR,
          timeoutMs: TEST_RENDER_TIMEOUT_MS,
          cacheBytes: 10 * 1024 * 1024,
          concurrency: 2,
        },
      }),
    }),
    activeChurchResolver: activeChurchResolver as never,
    sessionGateway: testSessionGateway(),
    authorityGuard: new AuthorityGuard({
      manager: new DbAuthorityManager({
        permissionCatalog,
        actorRepository: new DrizzleAuthorityActorResolver({ db }),
        scopeRepository: {} as never,
        ministryRepository: new DrizzleMinistryRepository({
          db,
          reviewAnswers: [],
        }),
      }),
    }),
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
    },
    { prefix: '/api/v1' },
  );
  await app.ready();
  return app;
}
