import { invitation } from '@church/db';
import { and, eq } from 'drizzle-orm';
import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import { testDb } from '@/tests/integration/repositories/setup';

/** The development recipe's pending admin Church Invitation of Igreja Semente. */
const INVITEE_EMAIL = 'renata.alves@convidados.test';
const NEW_ADMIN_EMAIL = 'nova.admin@authorization-matrix.test';
const IDEMPOTENCY_KEY = '5eed1648-0000-4000-8000-0000000001de';

interface ChurchInvitationTargets {
  invitationId: string;
}

/**
 * Igreja Semente's Church Invitations: the admin list and actions, and the
 * invitee's redemption pages for the same pending admin invitation.
 */
export const churchInvitationRows = defineRowGroup<ChurchInvitationTargets>({
  name: 'Church Invitations',
  targets: async ({ seeded }) => {
    const [row] = await testDb
      .select({ id: invitation.id })
      .from(invitation)
      .where(
        and(
          eq(invitation.organizationId, seeded.church.id),
          eq(invitation.email, INVITEE_EMAIL),
        ),
      )
      .limit(1);
    if (!row) throw new Error(`No Church Invitation for ${INVITEE_EMAIL}.`);
    return { invitationId: row.id };
  },
  operations: [
    {
      method: 'GET',
      route: '/api/v1/invitations/',
      operationId: 'listInvitations',
      target: "the caller's Active Church",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: allowed(200),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/invitations/{kind}/{id}',
      operationId: 'getInvitation',
      target: "Renata Alves's pending admin invitation",
      request: ({ invitationId }) => ({
        params: { kind: 'church', id: invitationId },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(404, 'NOT_FOUND'),
        leader: denied(404, 'NOT_FOUND'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/invitations/admin',
      operationId: 'mintAdminInvitation',
      target: 'a new address, invited as ChurchAdmin',
      request: () => ({ body: { email: NEW_ADMIN_EMAIL } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(201),
        churchAdmin: allowed(201),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: allowed(201),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/invitations/church/{invitationId}/resend',
      operationId: 'resendChurchInvitation',
      target: "Renata Alves's pending admin invitation",
      request: ({ invitationId }) => ({ params: { invitationId } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/invitations/church/{invitationId}/revoke',
      operationId: 'revokeChurchInvitation',
      target: "Renata Alves's pending admin invitation",
      request: ({ invitationId }) => ({ params: { invitationId } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(204),
        churchAdmin: allowed(204),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/redemption/church/{invitationId}',
      operationId: 'previewChurchInvitation',
      target: "Renata Alves's pending admin invitation",
      request: ({ invitationId }) => ({ params: { invitationId } }),
      expected: {
        signedOut: allowed(200),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/redemption/church/{invitationId}/code',
      operationId: 'requestChurchInvitationVerificationCode',
      target: "Renata Alves's pending admin invitation",
      request: ({ invitationId }) => ({ params: { invitationId } }),
      expected: {
        signedOut: allowed(200),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/redemption/church/{invitationId}/redeem',
      operationId: 'redeemChurchInvitation',
      target: "Renata Alves's pending admin invitation, with a wrong code",
      request: ({ invitationId }) => ({
        params: { invitationId },
        body: {
          name: 'Renata Alves',
          password: 'matrix-password-123',
          code: '000000',
          idempotencyKey: IDEMPOTENCY_KEY,
        },
      }),
      expected: {
        signedOut: allowed(200),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/redemption/church/{invitationId}/decline',
      operationId: 'declineChurchInvitation',
      target: "Renata Alves's pending admin invitation",
      request: ({ invitationId }) => ({ params: { invitationId } }),
      expected: {
        signedOut: allowed(200),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/redemption/church/{invitationId}/review',
      operationId: 'getChurchInvitationReviewStatus',
      target: "Renata Alves's pending admin invitation",
      request: ({ invitationId }) => ({ params: { invitationId } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/redemption/church/{invitationId}/accept',
      operationId: 'acceptChurchInvitation',
      target:
        "Renata Alves's pending admin invitation, with a forged review token",
      request: ({ invitationId }) => ({
        params: { invitationId },
        body: { idempotencyKey: IDEMPOTENCY_KEY, reviewToken: 'forged-token' },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(403, 'FORBIDDEN'),
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(403, 'FORBIDDEN'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
  ],
});
