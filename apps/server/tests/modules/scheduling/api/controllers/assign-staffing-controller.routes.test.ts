import { appConfig, withAllParkedOn } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { NotFoundError } from '@lunalabs/building-blocks';
import { parseInstant } from '@lunalabs/time';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createFastify } from '@/main/fastify/setup';
import { Assignment } from '@/modules/scheduling/domain/entities/assignment';
import { AssignmentAudit } from '@/modules/scheduling/domain/entities/assignment-audit';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { AssignControllers } from '@/tests/test-support/assign-controllers';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: {
    api: {
      getSession: vi.fn(),
    },
  },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const participationManager = {
  listScheduleSummaries: vi.fn(),
  listEligibleVolunteers: vi.fn(),
  getCompletion: vi.fn(),
  getCycleBuilderData: vi.fn(),
  publishCycle: vi.fn(),
  sendScheduleUpdates: vi.fn(),
};

const assignmentManager = {
  getAssignment: vi.fn(),
  createParticipationAssignment: vi.fn(),
  deleteAssignment: vi.fn(),
  reassignParticipationAssignment: vi.fn(),
  moveParticipationAssignment: vi.fn(),
  listAuditLogForCycle: vi.fn(),
};

const activeChurchResolver = {
  resolve: vi.fn(),
};

const authorityGuard = {
  decidePermissionAnywhere: vi.fn(),
  decideMinistryPermission: vi.fn(),
};

const schedulingAuthority = {
  decideParticipationPermission: vi.fn(),
  decideShiftPermission: vi.fn(),
};

/** Each object decision's mock: Core's for a Ministry, Scheduling's for its own objects. */
const decisionMocks = {
  decideMinistryPermission: authorityGuard.decideMinistryPermission,
  ...schedulingAuthority,
};

let app: FastifyTypedInstance;

async function buildApp(config: typeof appConfig) {
  const instanceApp = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new AssignControllers({
    sessionGateway: testSessionGateway(),
    scheduleBuilderReader: participationManager as never,
    assignmentProposalManager: participationManager as never,
    schedulePublisher: participationManager as never,
    scheduleReadModel: participationManager as never,
    assignmentManager: assignmentManager as never,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: authorityGuard as never,
    schedulingAuthority,
    config,
  });
  await instanceApp.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
    },
    { prefix: '/api/v1' },
  );
  await instanceApp.ready();
  return instanceApp;
}

let parkedOnApp: FastifyTypedInstance;

beforeAll(async () => {
  app = await buildApp(appConfig);
  parkedOnApp = await buildApp(withAllParkedOn(appConfig) as typeof appConfig);
});

afterAll(async () => {
  await app.close();
  await parkedOnApp.close();
});

beforeEach(() => {
  vi.resetAllMocks();
  mockGetSession.mockResolvedValue({
    user: { id: 'leader-user' },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: '11111111-1111-4111-8111-111111111111',
    volunteerId: '44444444-4444-4444-8444-444444444444',
    autoSelected: false,
  });
  authorityGuard.decidePermissionAnywhere.mockResolvedValue({ allowed: true });
  authorityGuard.decideMinistryPermission.mockResolvedValue({ allowed: true });
  schedulingAuthority.decideParticipationPermission.mockResolvedValue({
    allowed: true,
  });
  schedulingAuthority.decideShiftPermission.mockResolvedValue({
    allowed: true,
  });
  assignmentManager.getAssignment.mockResolvedValue({
    shiftId: '66666666-6666-6666-8666-666666666666',
  });
});

const ASSIGN_MINISTRY = '55555555-5555-5555-8555-555555555555';
const ASSIGN_CYCLE = '77777777-7777-7777-8777-777777777777';
const ASSIGN_SHIFT = '66666666-6666-6666-8666-666666666666';
const ASSIGN_PARTICIPATION = '22222222-2222-2222-8222-222222222222';
const ASSIGN_ASSIGNMENT = '88888888-8888-8888-8888-888888888888';

interface ScopedAssignRoute {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  url: string;
  decision:
    | 'decideMinistryPermission'
    | 'decideParticipationPermission'
    | 'decideShiftPermission';
  payload?: Record<string, unknown>;
  /** Routes addressed by Assignment id: "missing" is an unknown Assignment. */
  byAssignment?: boolean;
}

const scopedAssignRoutes: ScopedAssignRoute[] = [
  {
    method: 'GET',
    url: `/api/v1/assign/cycles/${ASSIGN_CYCLE}/builder?ministryId=${ASSIGN_MINISTRY}`,
    decision: 'decideMinistryPermission',
  },
  {
    method: 'POST',
    url: `/api/v1/assign/cycles/${ASSIGN_CYCLE}/publish?ministryId=${ASSIGN_MINISTRY}`,
    decision: 'decideMinistryPermission',
    payload: {},
  },
  {
    method: 'POST',
    url: `/api/v1/assign/cycles/${ASSIGN_CYCLE}/send-updates?ministryId=${ASSIGN_MINISTRY}`,
    decision: 'decideMinistryPermission',
  },
  {
    method: 'GET',
    url: `/api/v1/assign/shifts/${ASSIGN_SHIFT}/eligible-volunteers`,
    decision: 'decideShiftPermission',
  },
  {
    method: 'POST',
    url: `/api/v1/assign/shifts/${ASSIGN_SHIFT}/assignments`,
    decision: 'decideShiftPermission',
    payload: {
      volunteerId: 'volunteer-2',
      shiftRequirementId: 'requirement-1',
    },
  },
  {
    method: 'DELETE',
    url: `/api/v1/assign/assignments/${ASSIGN_ASSIGNMENT}`,
    decision: 'decideShiftPermission',
    byAssignment: true,
  },
  {
    method: 'PATCH',
    url: `/api/v1/assign/assignments/${ASSIGN_ASSIGNMENT}/reassign`,
    decision: 'decideShiftPermission',
    payload: { volunteerId: 'volunteer-2' },
    byAssignment: true,
  },
  {
    method: 'PATCH',
    url: `/api/v1/assign/assignments/${ASSIGN_ASSIGNMENT}/move`,
    decision: 'decideShiftPermission',
    payload: { shiftRequirementId: '99999999-9999-4999-8999-999999999999' },
    byAssignment: true,
  },
  {
    method: 'GET',
    url: `/api/v1/assign/participations/${ASSIGN_PARTICIPATION}/completion`,
    decision: 'decideParticipationPermission',
  },
];

function expectNoAssignWork(): void {
  const { getAssignment: _scopeRead, ...assignmentWork } = assignmentManager;
  for (const operation of [
    ...Object.values(participationManager),
    ...Object.values(assignmentWork),
  ]) {
    expect(operation).not.toHaveBeenCalled();
  }
}

describe('Assign route refusals', () => {
  it.each(
    scopedAssignRoutes,
  )('$method $url: missing and hidden objects share one 404', async ({
    method,
    url,
    decision,
    payload,
    byAssignment,
  }) => {
    if (byAssignment) {
      assignmentManager.getAssignment.mockRejectedValueOnce(
        new NotFoundError(`Assignment not found: ${ASSIGN_ASSIGNMENT}`),
      );
    } else {
      decisionMocks[decision].mockResolvedValueOnce({
        allowed: false,
        reason: 'RESOURCE_NOT_FOUND',
      });
    }
    const missing = await app.inject({ method, url, payload });
    decisionMocks[decision].mockResolvedValueOnce({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    const hidden = await app.inject({ method, url, payload });

    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({
      error: 'NOT_FOUND',
      message: m.error_not_found(),
    });
    expect(hidden).toMatchObject({ statusCode: 404, body: missing.body });
    expectNoAssignWork();
  });

  it.each(
    scopedAssignRoutes,
  )('$method $url: 403 without the scheduling function', async ({
    method,
    url,
    decision,
    payload,
  }) => {
    decisionMocks[decision].mockResolvedValue({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    authorityGuard.decidePermissionAnywhere.mockResolvedValue({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });

    const response = await app.inject({ method, url, payload });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      error: 'FORBIDDEN',
      message: m.error_forbidden(),
    });
    expectNoAssignWork();
  });
});

describe('Assign routes', () => {
  it('refuses a signed-out move', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/assign/assignments/${ASSIGN_ASSIGNMENT}/move`,
      payload: { shiftRequirementId: '99999999-9999-4999-8999-999999999999' },
    });
    expect(response.statusCode).toBe(401);
    expectNoAssignWork();
  });

  it('returns 401 for any route when there is no session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/assign/shifts/66666666-6666-6666-8666-666666666666/eligible-volunteers',
    });

    expect(response.statusCode).toBe(401);
    expect(participationManager.listEligibleVolunteers).not.toHaveBeenCalled();
  });

  it('GET /api/v1/assign/shifts/:id/eligible-volunteers returns ranked volunteers', async () => {
    participationManager.listEligibleVolunteers.mockResolvedValue([
      {
        volunteerId: 'vol-1',
        volunteerName: 'Ada Lovelace',
        answerState: 'available',
        conflict: null,
        lastServedAt: parseInstant({ value: '2026-08-01T10:00:00.000Z' }),
        qualifiedRoleIds: ['role-1'],
        ministryAccessLevel: 'volunteer',
      },
    ]);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/assign/shifts/66666666-6666-6666-8666-666666666666/eligible-volunteers',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      volunteers: [
        {
          volunteerId: 'vol-1',
          volunteerName: 'Ada Lovelace',
          answerState: 'available',
          conflict: null,
          lastServedAt: '2026-08-01T10:00:00.000Z',
          qualifiedRoleIds: ['role-1'],
          ministryAccessLevel: 'volunteer',
        },
      ],
    });
  });

  it('POST /api/v1/assign/shifts/:id/assignments returns 201 with warnings', async () => {
    assignmentManager.createParticipationAssignment.mockResolvedValue({
      assignment: new Assignment({
        props: {
          churchId: '11111111-1111-4111-8111-111111111111',
          eventTimeBlockId: '77777777-7777-7777-8777-777777777777',
          participationId: '22222222-2222-2222-8222-222222222222',
          shiftId: '66666666-6666-6666-8666-666666666666',
          volunteerId: 'vol-1',
          roleId: 'role-1',
          shiftRequirementId: '88888888-8888-8888-8888-888888888888',
          status: 'pending',
        },
        id: 'assign-1',
      }),
      warnings: [
        {
          type: 'UNAVAILABLE',
          details: 'Volunteer is unavailable',
        },
      ],
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/assign/shifts/66666666-6666-6666-8666-666666666666/assignments',
      payload: {
        volunteerId: 'vol-1',
        shiftRequirementId: '88888888-8888-8888-8888-888888888888',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(
      assignmentManager.createParticipationAssignment,
    ).toHaveBeenCalledWith({
      churchId: '11111111-1111-4111-8111-111111111111',
      shiftId: '66666666-6666-6666-8666-666666666666',
      volunteerId: 'vol-1',
      shiftRequirementId: '88888888-8888-8888-8888-888888888888',
      actorId: 'leader-user',
    });
    expect(response.json()).toEqual({
      assignment: {
        id: 'assign-1',
        churchId: '11111111-1111-4111-8111-111111111111',
        eventTimeBlockId: '77777777-7777-7777-8777-777777777777',
        participationId: '22222222-2222-2222-8222-222222222222',
        shiftId: '66666666-6666-6666-8666-666666666666',
        volunteerId: 'vol-1',
        shiftRequirementId: '88888888-8888-8888-8888-888888888888',
        roleId: 'role-1',
        status: 'pending',
        assignedAt: expect.any(String),
      },
      warnings: [
        {
          type: 'UNAVAILABLE',
          details: 'Volunteer is unavailable',
        },
      ],
    });
  });

  it('rejects a request that combines a ShiftRequirement with caller-supplied Role', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/assign/shifts/66666666-6666-6666-8666-666666666666/assignments',
      payload: {
        volunteerId: 'vol-1',
        shiftRequirementId: '88888888-8888-8888-8888-888888888888',
        roleId: 'role-1',
      },
    });

    expect(response.statusCode).toBe(422);
    expect(
      assignmentManager.createParticipationAssignment,
    ).not.toHaveBeenCalled();
  });

  it('rejects the legacy role-only create contract', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/assign/shifts/66666666-6666-6666-8666-666666666666/assignments',
      payload: { volunteerId: 'vol-1', roleId: 'role-1' },
    });

    expect(response.statusCode).toBe(422);
    expect(
      assignmentManager.createParticipationAssignment,
    ).not.toHaveBeenCalled();
  });

  it('POST /api/v1/assign/cycles/:id/publish returns 200 and reports below-full without confirm', async () => {
    const url =
      '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/publish?ministryId=22222222-2222-2222-8222-222222222222';
    participationManager.publishCycle.mockResolvedValueOnce({
      published: true,
      belowFull: false,
      participations: [],
    });

    const okResponse = await app.inject({
      method: 'POST',
      url,
      payload: { confirmBelowFull: true },
    });

    expect(okResponse.statusCode).toBe(200);
    expect(okResponse.json()).toEqual({
      published: true,
      belowFull: false,
      participations: [],
    });

    participationManager.publishCycle.mockResolvedValueOnce({
      published: false,
      belowFull: true,
      participations: [],
    });

    const blockedResponse = await app.inject({
      method: 'POST',
      url,
      payload: {},
    });

    expect(blockedResponse.statusCode).toBe(200);
    expect(blockedResponse.json()).toEqual({
      published: false,
      belowFull: true,
      participations: [],
    });
  });

  it('PATCH /api/v1/assign/assignments/:id/reassign returns 200 with the new assignment', async () => {
    assignmentManager.reassignParticipationAssignment.mockResolvedValue({
      warnings: [],
      assignment: new Assignment({
        props: {
          churchId: '11111111-1111-4111-8111-111111111111',
          eventTimeBlockId: '77777777-7777-7777-8777-777777777777',
          participationId: '22222222-2222-2222-8222-222222222222',
          shiftId: '66666666-6666-6666-8666-666666666666',
          volunteerId: 'vol-2',
          roleId: 'role-1',
          shiftRequirementId: '00000000-0000-4000-8000-000000000021' as never,
          status: 'pending',
        },
        id: 'assign-2',
      }),
    });

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/assign/assignments/${ASSIGN_ASSIGNMENT}/reassign`,
      payload: {
        volunteerId: 'vol-2',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().warnings).toEqual([]);
    expect(response.json().assignment).toEqual({
      id: 'assign-2',
      churchId: '11111111-1111-4111-8111-111111111111',
      eventTimeBlockId: '77777777-7777-7777-8777-777777777777',
      participationId: '22222222-2222-2222-8222-222222222222',
      shiftId: '66666666-6666-6666-8666-666666666666',
      volunteerId: 'vol-2',
      roleId: 'role-1',
      shiftRequirementId: '00000000-0000-4000-8000-000000000021',
      status: 'pending',
      assignedAt: expect.any(String),
    });
  });

  it('PATCH /api/v1/assign/assignments/:id/reassign returns generic 404 when the Assignment has no Shift scope', async () => {
    assignmentManager.getAssignment.mockResolvedValue({ shiftId: undefined });

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/assign/assignments/${ASSIGN_ASSIGNMENT}/reassign`,
      payload: {
        volunteerId: 'vol-2',
      },
    });

    expect(response.statusCode).toBe(404);
    expect(schedulingAuthority.decideShiftPermission).not.toHaveBeenCalled();
    expect(
      assignmentManager.reassignParticipationAssignment,
    ).not.toHaveBeenCalled();
  });

  it('GET /api/v1/assign/cycles/:id/builder allows a Ministry leader and denies a non-leader', async () => {
    participationManager.getCycleBuilderData.mockResolvedValue({
      affectedVolunteerCount: 0,
      cycle: {
        id: 'cycle-1',
        name: 'August',
        startDate: '2026-08-01',
        endDate: '2026-08-31',
      } as never,
      events: [],
      roles: [],
    });

    const allowed = await app.inject({
      method: 'GET',
      url: '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/builder?ministryId=22222222-2222-2222-8222-222222222222',
    });
    expect(allowed.statusCode).toBe(200);

    authorityGuard.decideMinistryPermission.mockResolvedValueOnce({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    authorityGuard.decidePermissionAnywhere.mockResolvedValueOnce({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    const denied = await app.inject({
      method: 'GET',
      url: '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/builder?ministryId=22222222-2222-2222-8222-222222222222',
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toEqual({
      error: 'FORBIDDEN',
      message: m.error_forbidden(),
    });
  });

  it('GET /api/v1/assign/teams/:id/cycles-summary is gone (404)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/assign/teams/33333333-3333-4333-8333-333333333333/cycles-summary?ministryId=22222222-2222-2222-8222-222222222222',
    });

    expect(response.statusCode).toBe(404);
  });

  it('GET /api/v1/assign/cycles/:id/builder denies a TeamLeader as a plain Volunteer and ignores teamId', async () => {
    authorityGuard.decideMinistryPermission.mockResolvedValue({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    authorityGuard.decidePermissionAnywhere.mockResolvedValue({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/builder?ministryId=22222222-2222-2222-8222-222222222222&teamId=33333333-3333-4333-8333-333333333333',
    });

    expect(response.statusCode).toBe(403);
    expect(participationManager.getCycleBuilderData).not.toHaveBeenCalled();
  });

  it('GET /api/v1/assign/cycles/:id/audit is 404 while the audit panel is parked', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/audit?ministryId=22222222-2222-2222-8222-222222222222',
    });
    expect(response.statusCode).toBe(404);
    expect(assignmentManager.listAuditLogForCycle).not.toHaveBeenCalled();
  });

  it('GET /api/v1/assign/cycles/:id/audit (auditPanel on) allows a Ministry leader and denies a non-leader', async () => {
    assignmentManager.listAuditLogForCycle.mockResolvedValue([]);

    const allowed = await parkedOnApp.inject({
      method: 'GET',
      url: '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/audit?ministryId=22222222-2222-2222-8222-222222222222',
    });
    expect(allowed.statusCode).toBe(200);
    expect(assignmentManager.listAuditLogForCycle).toHaveBeenCalledWith({
      churchId: '11111111-1111-4111-8111-111111111111',
      cycleId: '11111111-1111-1111-8111-111111111111',
      ministryId: '22222222-2222-2222-8222-222222222222',
    });

    authorityGuard.decideMinistryPermission.mockResolvedValueOnce({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    authorityGuard.decidePermissionAnywhere.mockResolvedValueOnce({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    const denied = await parkedOnApp.inject({
      method: 'GET',
      url: '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/audit?ministryId=22222222-2222-2222-8222-222222222222',
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toEqual({
      error: 'FORBIDDEN',
      message: m.error_forbidden(),
    });
  });

  it('GET /api/v1/assign/cycles/:id/audit (auditPanel on) answers a null actor for one who deleted their account', async () => {
    const occurredAt = parseInstant({ value: '2026-02-01T00:00:00.000Z' });
    assignmentManager.listAuditLogForCycle.mockResolvedValue([
      new AssignmentAudit({
        props: {
          churchId: '11111111-1111-4111-8111-111111111111',
          assignmentId: 'a1',
          actorId: null,
          action: 'created',
          occurredAt,
        },
        id: 'aud1',
      }),
    ]);

    const response = await parkedOnApp.inject({
      method: 'GET',
      url: '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/audit?ministryId=22222222-2222-2222-8222-222222222222',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [
        {
          id: 'aud1',
          assignmentId: 'a1',
          actorId: null,
          action: 'created',
          timestamp: '2026-02-01T00:00:00.000Z',
        },
      ],
    });
  });

  it('POST /api/v1/assign/cycles/:id/publish denies a non-leader of the ministry', async () => {
    authorityGuard.decideMinistryPermission.mockResolvedValueOnce({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    authorityGuard.decidePermissionAnywhere.mockResolvedValueOnce({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/assign/cycles/11111111-1111-1111-8111-111111111111/publish?ministryId=22222222-2222-2222-8222-222222222222',
      payload: {},
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      error: 'FORBIDDEN',
      message: m.error_forbidden(),
    });
    expect(participationManager.publishCycle).not.toHaveBeenCalled();
  });

  it('POST /api/v1/assign/participations/:id/publish is gone (404)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/assign/participations/11111111-1111-1111-8111-111111111111/publish',
      payload: {},
    });

    expect(response.statusCode).toBe(404);
  });
});
