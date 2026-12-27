import { appConfig } from '@church/app-config';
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
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { ChurchInvitationId } from '@/modules/core/domain/branded-ids/church-invitation-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IRedemptionManager } from '@/modules/core/domain/contracts/application/redemption-manager';
import type { IVolunteerTransferManager } from '@/modules/core/domain/contracts/application/volunteer-transfer-manager';
import { VerificationCodeError } from '@/modules/core/domain/errors/verification-code-error';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { RedemptionControllers } from '@/tests/test-support/redemption-controllers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const INVITATION_ID = '11111111-1111-4111-8111-111111111111';
const VOLUNTEER_ID = '22222222-2222-4222-8222-222222222222';
const MINISTRY_ID = '33333333-3333-4333-8333-333333333333';
const ROLE_ID = '44444444-4444-4444-8444-444444444444';
const CHURCH_ID = '66666666-6666-4666-8666-666666666666';
const AUTH_COOKIE = 'better-auth.session_token=session-token';
const USER_ID = 'usr_1';

const redemptionManager: IRedemptionManager = {
  getPublicPreview: vi.fn(),
  requestVerificationCode: vi.fn(),
  redeemNewUser: vi.fn(),
  acceptPendingMinistryInvitation: vi.fn(),
  getAuthenticatedInvitationStatus: vi.fn(),
  getChurchInvitationReviewStatus: vi.fn(),
  acceptChurchInvitation: vi.fn(),
  acceptExistingMember: vi.fn(),
  declineInvitation: vi.fn(),
  declineChurchInvitation: vi.fn(),
  getDebugVerificationCode: vi.fn(),
  getDebugInvitationLink: vi.fn(),
};

const volunteerTransferManager: IVolunteerTransferManager = {
  getTransferPreview: vi.fn(),
  confirmTransfer: vi.fn(),
};

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new RedemptionControllers({
    sessionGateway: testSessionGateway(),
    redemptionManager,
    volunteerTransferManager,
    config: appConfig,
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
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe('RedemptionController', () => {
  it('returns only the public preview fields for an available plain invitation', async () => {
    vi.mocked(redemptionManager.getPublicPreview).mockResolvedValue({
      churchId: ChurchId.from('33333333-3333-4333-8333-333333333333'),
      churchInvitationId: ChurchInvitationId.from(INVITATION_ID),
      email: 'invitee@example.test',
      churchName: 'St. Peter',
      churchAccessLevel: 'admin',
      expiresAt: new Date('2026-08-03T12:00:00.000Z'),
      inviterName: 'Maria Souza',
      ministries: [],
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${INVITATION_ID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      email: 'invitee@example.test',
      churchName: 'St. Peter',
      churchAccessLevel: 'admin',
      expiresAt: '2026-08-03T12:00:00.000Z',
      inviterName: 'Maria Souza',
      ministries: [],
    });
  });

  it('returns the same unavailable response from preview and code request', async () => {
    vi.mocked(redemptionManager.getPublicPreview).mockResolvedValue(null);
    vi.mocked(redemptionManager.requestVerificationCode).mockResolvedValue(
      false,
    );

    const previewResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${INVITATION_ID}`,
    });
    const codeResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${INVITATION_ID}/code`,
    });

    expect(previewResponse.statusCode).toBe(404);
    expect(codeResponse.statusCode).toBe(404);
    const unavailable = {
      error: 'INVITATION_UNAVAILABLE',
      message: 'Este convite não está disponível.',
    };
    expect(previewResponse.json()).toEqual(unavailable);
    expect(codeResponse.json()).toEqual(unavailable);
  });

  it('gives each invitation its own budget per action, never one per network', async () => {
    vi.mocked(redemptionManager.getPublicPreview).mockResolvedValue(null);
    vi.mocked(redemptionManager.requestVerificationCode).mockResolvedValue(
      false,
    );
    const spentId = '11111111-1111-4111-8111-1111111111a1';
    const otherId = '11111111-1111-4111-8111-1111111111a2';
    const remoteAddress = '203.0.113.10';

    const { maxRequests } = appConfig.redemptionRateLimit.perPerson;
    for (let requestCount = 0; requestCount < maxRequests; requestCount += 1) {
      await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/church/${spentId}`,
        remoteAddress,
      });
    }
    const spentPreview = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${spentId}`,
      remoteAddress,
    });
    const sameInvitationCode = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${spentId}/code`,
      remoteAddress,
    });
    const otherInvitationPreview = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${otherId}`,
      remoteAddress,
    });

    expect(spentPreview.statusCode).toBe(429);
    expect(spentPreview.json()).toEqual({
      error: 'RATE_LIMITED',
      message: 'Muitas tentativas. Tente novamente em instantes.',
    });
    expect(redemptionManager.getPublicPreview).toHaveBeenCalledTimes(
      maxRequests + 1,
    );
    expect(sameInvitationCode.statusCode).toBe(404);
    expect(otherInvitationPreview.statusCode).toBe(404);
  });

  it('refuses a flood from one network across many invitations', async () => {
    vi.mocked(redemptionManager.getPublicPreview).mockResolvedValue(null);
    const remoteAddress = '203.0.113.11';

    const { maxRequests } = appConfig.redemptionRateLimit.perIp;
    for (let requestCount = 0; requestCount < maxRequests; requestCount += 1) {
      const suffix = requestCount.toString(16).padStart(12, '0');
      await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/church/11111111-1111-4111-8111-${suffix}`,
        remoteAddress,
      });
    }
    const flooded = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${INVITATION_ID}/decline`,
      remoteAddress,
    });
    const otherNetwork = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${INVITATION_ID}`,
      remoteAddress: '203.0.113.12',
    });

    expect(flooded.statusCode).toBe(429);
    expect(redemptionManager.declineChurchInvitation).not.toHaveBeenCalled();
    expect(otherNetwork.statusCode).toBe(404);
  });

  it('does not disclose a verification-code resend cooldown', async () => {
    vi.mocked(redemptionManager.requestVerificationCode).mockRejectedValue(
      new VerificationCodeError({
        code: 'VERIFICATION_CODE_RESEND_COOLDOWN_ACTIVE',
      }),
    );

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${INVITATION_ID}/code`,
      remoteAddress: '198.51.100.10',
    });

    expect(response.statusCode).toBe(429);
    expect(response.json()).toEqual({
      error: 'RATE_LIMITED',
      message: 'Muitas tentativas. Tente novamente em instantes.',
    });
  });

  it('forwards the authenticated session cookie on a full redemption', async () => {
    vi.mocked(redemptionManager.redeemNewUser).mockResolvedValue({
      kind: 'full-success',
      volunteerId: VolunteerId.from(VOLUNTEER_ID),
      sessionCookie: 'better-auth.session_token=token; Path=/; HttpOnly',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${INVITATION_ID}/redeem`,
      payload: {
        name: 'New Volunteer',
        password: 'correct-horse-battery-staple',
        code: '123456',
        idempotencyKey: '55555555-5555-4555-8555-555555555555',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['set-cookie']).toContain(
      'better-auth.session_token',
    );
    expect(response.json()).toEqual({
      kind: 'full-success',
      volunteerId: VOLUNTEER_ID,
    });
  });

  it('passes the committed cross-Church split through with its session, naming both Churches', async () => {
    vi.mocked(redemptionManager.redeemNewUser).mockResolvedValue({
      kind: 'church-only',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchId: ChurchId.from(
        '33333333-3333-4333-8333-333333333333',
      ),
      destinationChurchName: 'Northgate Community Church',
      ministryInvitationId: MinistryInvitationId.from(INVITATION_ID),
      ministryName: 'Worship',
      sessionCookie: 'better-auth.session_token=split-session; HttpOnly',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${INVITATION_ID}/redeem`,
      payload: {
        name: 'New Volunteer',
        password: 'correct-horse-battery-staple',
        code: '123456',
        idempotencyKey: '55555555-5555-4555-8555-555555555555',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['set-cookie']).toContain('split-session');
    expect(response.json()).toEqual({
      kind: 'church-only',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchId: '33333333-3333-4333-8333-333333333333',
      destinationChurchName: 'Northgate Community Church',
      ministryInvitationId: INVITATION_ID,
      ministryName: 'Worship',
    });
  });

  it('returns a typed terminal failure when verification cannot proceed', async () => {
    vi.mocked(redemptionManager.redeemNewUser).mockResolvedValue({
      kind: 'terminal-failure',
      reason: 'VERIFICATION_FAILED',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${INVITATION_ID}/redeem`,
      payload: {
        name: 'New Volunteer',
        password: 'correct-horse-battery-staple',
        code: '000000',
        idempotencyKey: '55555555-5555-4555-8555-555555555555',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'VERIFICATION_FAILED',
    });
  });

  it('hands back the debug verification code the manager reports', async () => {
    vi.mocked(redemptionManager.getDebugVerificationCode).mockResolvedValue(
      '654321',
    );

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${INVITATION_ID}/debug-code`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ code: '654321' });
  });

  it('hands back the captured joining link for an address', async () => {
    const link = 'https://app.church.test/invitations/church/abc';
    vi.mocked(redemptionManager.getDebugInvitationLink).mockResolvedValue(link);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/redemption/debug-invitation-link?email=invitee%40example.com',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ redemptionUrl: link });
    expect(redemptionManager.getDebugInvitationLink).toHaveBeenCalledWith({
      email: 'invitee@example.com',
    });
  });

  it('404s the debug link route when no invitation email was captured for the address', async () => {
    vi.mocked(redemptionManager.getDebugInvitationLink).mockResolvedValue(null);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/redemption/debug-invitation-link?email=invitee%40example.com',
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error).toBe('INVITATION_UNAVAILABLE');
  });

  it('404s the debug-code route when no code was captured for the invitation', async () => {
    vi.mocked(redemptionManager.getDebugVerificationCode).mockResolvedValue(
      null,
    );

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${INVITATION_ID}/debug-code`,
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: 'INVITATION_UNAVAILABLE',
      message: 'Este convite não está disponível.',
    });
  });
});

describe('GET /redemption/ministry/:invitationId', () => {
  it('returns 401 when there is no session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}`,
    });

    expect(response.statusCode).toBe(401);
    expect(
      redemptionManager.getAuthenticatedInvitationStatus,
    ).not.toHaveBeenCalled();
  });

  it('returns the redeemable status for the intended, authenticated User', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: USER_ID },
      session: { activeOrganizationId: null },
    } as never);
    vi.mocked(
      redemptionManager.getAuthenticatedInvitationStatus,
    ).mockResolvedValue({
      kind: 'redeemable',
      invitationKind: 'ministry-only',
      email: 'existing-member@example.test',
      churchName: 'St. Peter',
      ministryName: 'Worship',
      ministryAccessLevel: 'volunteer',
      roleNames: ['Singer'],
      expiresAt: new Date('2026-08-03T12:00:00.000Z'),
      churchAccessLevel: null,
      ministries: [
        {
          ministryInvitationId: MinistryInvitationId.from(INVITATION_ID),
          ministryId: MinistryId.from(MINISTRY_ID),
          ministryName: 'Worship',
          ministryAccessLevel: 'volunteer',
          roleIds: [RoleId.from(ROLE_ID)],
          roleNames: ['Singer'],
          inviterName: 'Ana Admin',
          expiresAt: new Date('2026-08-03T12:00:00.000Z'),
        },
      ],
      reviewToken: 'reviewed-token',
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}`,
      headers: { cookie: AUTH_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      kind: 'redeemable',
      invitationKind: 'ministry-only',
      email: 'existing-member@example.test',
      churchName: 'St. Peter',
      ministryName: 'Worship',
      ministryAccessLevel: 'volunteer',
      roleNames: ['Singer'],
      expiresAt: '2026-08-03T12:00:00.000Z',
      churchAccessLevel: null,
      ministries: [
        {
          invitationId: INVITATION_ID,
          ministryName: 'Worship',
          ministryAccessLevel: 'volunteer',
          roleNames: ['Singer'],
          inviterName: 'Ana Admin',
          expiresAt: '2026-08-03T12:00:00.000Z',
        },
      ],
      reviewToken: 'reviewed-token',
    });
    expect(
      redemptionManager.getAuthenticatedInvitationStatus,
    ).toHaveBeenCalledWith({
      ministryInvitationId: INVITATION_ID,
      userId: USER_ID,
    });
  });

  it('surfaces only the masked addressed email for a wrong signed-in account', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: USER_ID },
      session: { activeOrganizationId: null },
    } as never);
    vi.mocked(
      redemptionManager.getAuthenticatedInvitationStatus,
    ).mockResolvedValue({
      kind: 'identity-mismatch',
      maskedEmail: 'e***@example.test',
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}`,
      headers: { cookie: AUTH_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      kind: 'identity-mismatch',
      maskedEmail: 'e***@example.test',
    });
  });

  it('shows what an already-accepted invitation granted, with the Church to continue into', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: USER_ID },
      session: { activeOrganizationId: null },
    } as never);
    vi.mocked(
      redemptionManager.getAuthenticatedInvitationStatus,
    ).mockResolvedValue({
      kind: 'already-accepted',
      churchId: ChurchId.from('33333333-3333-4333-8333-333333333333'),
      acceptedAt: new Date('2026-03-04T15:30:00.000Z'),
      churchTimeZone: 'America/Sao_Paulo',
      inviterName: 'Ana',
      ministryName: 'Louvor',
      ministryAccessLevel: 'volunteer',
      roleNames: ['Vocal'],
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}`,
      headers: { cookie: AUTH_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      kind: 'already-accepted',
      churchId: '33333333-3333-4333-8333-333333333333',
      acceptedAt: '2026-03-04T15:30:00.000Z',
      churchTimeZone: 'America/Sao_Paulo',
      inviterName: 'Ana',
      ministryName: 'Louvor',
      ministryAccessLevel: 'volunteer',
      roleNames: ['Vocal'],
    });
  });
});

describe('POST /redemption/ministry/:invitationId/accept', () => {
  it('returns 401 when there is no session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}/accept`,
      payload: {
        idempotencyKey: '55555555-5555-4555-8555-555555555555',
        reviewToken: 'reviewed-token',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(redemptionManager.acceptExistingMember).not.toHaveBeenCalled();
  });

  it('accepts on behalf of the authenticated, addressed User', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: USER_ID },
      session: { activeOrganizationId: null },
    } as never);
    vi.mocked(redemptionManager.acceptExistingMember).mockResolvedValue({
      kind: 'full-success',
      volunteerId: VolunteerId.from(VOLUNTEER_ID),
      churchId: ChurchId.from(CHURCH_ID),
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}/accept`,
      headers: { cookie: AUTH_COOKIE },
      payload: {
        idempotencyKey: '55555555-5555-4555-8555-555555555555',
        reviewToken: 'reviewed-token',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      kind: 'full-success',
      volunteerId: VOLUNTEER_ID,
      churchId: CHURCH_ID,
    });
    expect(redemptionManager.acceptExistingMember).toHaveBeenCalledWith({
      ministryInvitationId: INVITATION_ID,
      userId: USER_ID,
      sessionCookie: AUTH_COOKIE,
      idempotencyKey: '55555555-5555-4555-8555-555555555555',
      reviewToken: 'reviewed-token',
    });
  });

  it('is idempotent: acceptance already granted is reported, not re-executed', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: USER_ID },
      session: { activeOrganizationId: null },
    } as never);
    vi.mocked(redemptionManager.acceptExistingMember).mockResolvedValue({
      kind: 'already-accepted',
      churchId: ChurchId.from('33333333-3333-4333-8333-333333333333'),
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}/accept`,
      headers: { cookie: AUTH_COOKIE },
      payload: {
        idempotencyKey: '55555555-5555-4555-8555-555555555555',
        reviewToken: 'reviewed-token',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      kind: 'already-accepted',
      churchId: '33333333-3333-4333-8333-333333333333',
    });
  });
});

describe('signed-in invitation actions', () => {
  const PAYLOAD = {
    idempotencyKey: '55555555-5555-4555-8555-555555555555',
    reviewToken: 'reviewed-token',
  };
  const actAs = (userId: string, path: string) => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: userId },
      session: { activeOrganizationId: null },
    } as never);
    return app.inject({
      method: 'POST',
      url: `/api/v1/redemption/${path}`,
      headers: { cookie: AUTH_COOKIE },
      payload: PAYLOAD,
    });
  };

  it.each([
    'church/11111111-1111-4111-8111-111111111111/accept',
    'ministry/11111111-1111-4111-8111-111111111111/accept',
    'ministry/11111111-1111-4111-8111-111111111111/decline',
  ])('limits POST %s per account and action, never across accounts', async (path) => {
    vi.mocked(redemptionManager.acceptChurchInvitation).mockResolvedValue({
      kind: 'already-accepted',
      churchId: ChurchId.from(CHURCH_ID),
    } as never);
    vi.mocked(redemptionManager.acceptExistingMember).mockResolvedValue({
      kind: 'already-accepted',
      churchId: ChurchId.from(CHURCH_ID),
    });
    vi.mocked(redemptionManager.declineInvitation).mockResolvedValue({
      kind: 'declined',
    });
    const spender = `usr_spender_${path}`;
    const otherAction = path.endsWith('accept')
      ? 'ministry/11111111-1111-4111-8111-111111111111/decline'
      : 'church/11111111-1111-4111-8111-111111111111/accept';

    const { maxRequests } = appConfig.redemptionRateLimit.perPerson;
    for (let attempt = 0; attempt < maxRequests; attempt += 1) {
      expect((await actAs(spender, path)).statusCode).toBe(200);
    }
    const refused = await actAs(spender, path);

    expect(refused.statusCode).toBe(429);
    expect(refused.json()).toEqual({
      error: 'RATE_LIMITED',
      message: 'Muitas tentativas. Tente novamente em instantes.',
    });
    expect((await actAs(`usr_other_${path}`, path)).statusCode).toBe(200);
    expect((await actAs(spender, otherAction)).statusCode).toBe(200);
  });
});

describe('decline endpoints', () => {
  it('POST /redemption/ministry/:invitationId/decline returns 401 without a session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}/decline`,
    });

    expect(response.statusCode).toBe(401);
    expect(redemptionManager.declineInvitation).not.toHaveBeenCalled();
  });

  it('POST /redemption/ministry/:invitationId/decline rejects only the Ministry-only invitation', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: USER_ID },
      session: { activeOrganizationId: null },
    } as never);
    vi.mocked(redemptionManager.declineInvitation).mockResolvedValue({
      kind: 'declined',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/ministry/${INVITATION_ID}/decline`,
      headers: { cookie: AUTH_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ kind: 'declined' });
    expect(redemptionManager.declineInvitation).toHaveBeenCalledWith({
      ministryInvitationId: INVITATION_ID,
      userId: USER_ID,
      sessionCookie: AUTH_COOKIE,
    });
  });

  it('POST /redemption/church/:invitationId/decline is public and takes the Church Invitation id', async () => {
    vi.mocked(redemptionManager.declineChurchInvitation).mockResolvedValue({
      kind: 'declined',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${INVITATION_ID}/decline`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ kind: 'declined' });
    expect(redemptionManager.declineChurchInvitation).toHaveBeenCalledWith({
      churchInvitationId: INVITATION_ID,
    });
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it('POST /redemption/church/:invitationId/decline maps an unavailable invitation to 404', async () => {
    vi.mocked(redemptionManager.declineChurchInvitation).mockResolvedValue({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/church/${INVITATION_ID}/decline`,
    });

    expect(response.statusCode).toBe(404);
  });

  it('GET /redemption/transfer/:invitationId/preview returns 401 without a session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/transfer/${INVITATION_ID}/preview`,
    });

    expect(response.statusCode).toBe(401);
  });

  it('GET /redemption/transfer/:invitationId/preview serializes the reviewable impact for the authenticated User', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: USER_ID },
      session: { activeOrganizationId: null },
    } as never);
    vi.mocked(volunteerTransferManager.getTransferPreview).mockResolvedValue({
      kind: 'reviewable',
      sourceChurchName: 'Riverside Fellowship',
      sourceChurchTimezone: 'America/Sao_Paulo',
      sourceModulesOn: ['scheduling'],
      destinationChurchName: 'Northgate Community Church',
      endedMemberships: [{ ministryName: 'Hospitality' }],
      withdrawnAssignments: [
        {
          eventName: 'Transfer Sunday',
          eventTimeBlockStart: new Date('2026-09-20T09:00:00.000Z'),
          roleName: 'Greeter',
        },
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/transfer/${INVITATION_ID}/preview`,
      headers: { cookie: AUTH_COOKIE },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      kind: 'reviewable',
      sourceChurchName: 'Riverside Fellowship',
      sourceChurchTimezone: 'America/Sao_Paulo',
      sourceModulesOn: ['scheduling'],
      destinationChurchName: 'Northgate Community Church',
      endedMemberships: [{ ministryName: 'Hospitality' }],
      withdrawnAssignments: [
        {
          eventName: 'Transfer Sunday',
          eventTimeBlockStart: '2026-09-20T09:00:00.000Z',
          roleName: 'Greeter',
        },
      ],
    });
  });

  it('POST /redemption/transfer/:invitationId/confirm returns 401 without a session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/transfer/${INVITATION_ID}/confirm`,
      payload: {
        destinationChurchName: 'Northgate Community Church',
        password: 'correct-horse-battery-staple',
        idempotencyKey: '55555555-5555-4555-8555-555555555555',
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it('POST /redemption/transfer/:invitationId/confirm forwards the layer-3 inputs and returns the outcome without a session cookie', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: USER_ID },
      session: { activeOrganizationId: null },
    } as never);
    vi.mocked(volunteerTransferManager.confirmTransfer).mockResolvedValue({
      kind: 'password-mismatch',
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/transfer/${INVITATION_ID}/confirm`,
      headers: { cookie: AUTH_COOKIE },
      payload: {
        destinationChurchName: 'Northgate Community Church',
        password: 'wrong-password-here',
        idempotencyKey: '55555555-5555-4555-8555-555555555555',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ kind: 'password-mismatch' });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(volunteerTransferManager.confirmTransfer).toHaveBeenCalledWith({
      ministryInvitationId: INVITATION_ID,
      userId: USER_ID,
      destinationChurchName: 'Northgate Community Church',
      password: 'wrong-password-here',
      idempotencyKey: '55555555-5555-4555-8555-555555555555',
    });
  });

  it('POST /redemption/transfer/:invitationId/confirm limits password attempts per person, never across people', async () => {
    vi.mocked(volunteerTransferManager.confirmTransfer).mockResolvedValue({
      kind: 'password-mismatch',
    });
    const confirmAs = (userId: string) => {
      mockGetSession.mockResolvedValueOnce({
        user: { id: userId },
        session: { activeOrganizationId: null },
      } as never);
      return app.inject({
        method: 'POST',
        url: `/api/v1/redemption/transfer/${INVITATION_ID}/confirm`,
        headers: { cookie: AUTH_COOKIE },
        payload: {
          destinationChurchName: 'Northgate Community Church',
          password: 'wrong-password-here',
          idempotencyKey: '55555555-5555-4555-8555-555555555555',
        },
      });
    };

    const { maxRequests } = appConfig.volunteerTransferRateLimit;
    for (let attempt = 0; attempt < maxRequests; attempt += 1) {
      expect((await confirmAs('usr_guessing')).statusCode).toBe(200);
    }
    const refused = await confirmAs('usr_guessing');
    const otherPerson = await confirmAs('usr_other');

    expect(refused.statusCode).toBe(429);
    expect(refused.json()).toEqual({
      error: 'RATE_LIMITED',
      message: 'Muitas tentativas. Tente novamente em instantes.',
    });
    expect(otherPerson.statusCode).toBe(200);
    expect(volunteerTransferManager.confirmTransfer).toHaveBeenCalledTimes(
      maxRequests + 1,
    );
  });
});
