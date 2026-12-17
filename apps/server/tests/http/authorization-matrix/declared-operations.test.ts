import { describe, expect, it } from 'vitest';
import type { OpenApiPaths } from './coverage';
import { findDeclarationGaps } from './declared-operations';
import { coreOperations } from '@/modules/core/domain/permissions/core-operations';
import { corePermissions } from '@/modules/core/domain/permissions/core-permissions';
import { createOpenApiApp } from '@/scripts/openapi-app';

/** Volunteer Scheduling's operations, until it declares them (#1712). */
const SCHEDULING_OPERATIONS = [
  'answerAvailabilityCheck',
  'applyAssignmentProposal',
  'askScheduleAvailability',
  'coverSwapRequest',
  'createParticipationAssignment',
  'deleteParticipationAssignment',
  'getAskPreview',
  'getAssignmentDetail',
  'getAssignmentProposal',
  'getAvailabilityCheck',
  'getCycleAuditLog',
  'getCycleAvailabilityStatus',
  'getCycleBuilderData',
  'getCycleParticipation',
  'getEventGroups',
  'getMinistrySchedule',
  'getMinistrySwapRequest',
  'getParticipationCompletion',
  'getPublishedVolunteerSchedule',
  'getSchedule',
  'getScheduleExportData',
  'getScheduleExportFile',
  'getScheduleExportPreview',
  'getScheduleInsights',
  'keepSwapRequest',
  'listAvailabilityChecks',
  'listEligibleVolunteers',
  'listMinistrySwapRequests',
  'listSchedules',
  'listScheduleSummaries',
  'listUsualSetup',
  'markSwapRequest',
  'moveParticipationAssignment',
  'publishCycle',
  'raiseSwapRequest',
  'reassignParticipationAssignment',
  'remindSchedule',
  'saveEventGroups',
  'saveEventTimeBlockPreparation',
  'saveUsualSetupBlock',
  'sendScheduleUpdates',
  'setAvailabilityDeadline',
  'setMinistryDefaultDirection',
  'undoSwapRequest',
  'unmarkSwapRequest',
  'withdrawSwapRequest',
];

const document: OpenApiPaths = {
  paths: {
    '/things': {
      get: { operationId: 'listThings' },
      post: { operationId: 'createThing' },
    },
    '/api/auth/{*}': { get: {} },
  },
};
const things = {
  listThings: { permission: 'things.view' },
  createThing: { permission: 'things.change' },
  'GET /api/auth/{*}': { noPermission: 'better-auth' },
} as const;
const permissions = ['things.view', 'things.change'];

describe('operation declarations', () => {
  it('pass when every operation has one', () => {
    expect(
      findDeclarationGaps({ document, declarations: [things], permissions }),
    ).toEqual([]);
  });

  it('name an operation without one, and a permission left unused', () => {
    const { createThing: _removed, ...rest } = things;
    expect(
      findDeclarationGaps({ document, declarations: [rest], permissions }),
    ).toEqual([
      'createThing: no declaration',
      'things.change: no operation uses it',
    ]);
  });

  it('name one for an operation that is gone, or declared by two Modules', () => {
    const other = {
      listThings: { permission: 'things.view' },
      dropThing: { noPermission: 'closed' },
    } as const;
    expect(
      findDeclarationGaps({
        document,
        declarations: [things, other],
        permissions,
      }),
    ).toEqual([
      'listThings: declared twice',
      'dropThing: names no operation of the OpenAPI document',
    ]);
  });

  it('let go of the list of undeclared operations as they are declared', () => {
    expect(
      findDeclarationGaps({
        document,
        declarations: [things],
        permissions,
        undeclared: ['listThings', 'gone'],
      }),
    ).toEqual([
      'gone: names no operation of the OpenAPI document',
      'listThings: declared, so no longer undeclared',
    ]);
  });

  it('cover every Core operation of the generated OpenAPI document', async () => {
    const app = await createOpenApiApp();
    try {
      expect(
        findDeclarationGaps({
          document: app.swagger() as OpenApiPaths,
          declarations: [coreOperations],
          permissions: Object.keys(corePermissions.permissions),
          undeclared: SCHEDULING_OPERATIONS,
        }),
      ).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
