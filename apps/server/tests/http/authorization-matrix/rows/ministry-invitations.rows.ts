import { invitation, ministryInvitation } from '@church/db';
import { and, eq } from 'drizzle-orm';
import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import {
  ministryIdOf,
  roleIdOf,
} from '@/tests/http/authorization-matrix/seeded-targets';
import { testDb } from '@/tests/integration/repositories/setup';

/** The development recipe's pending Kids volunteer invitation. */
const KIDS_INVITEE_EMAIL = 'bruna.campos@convidados.test';
/** The development recipe's pending admin Church Invitation. */
const ADMIN_INVITEE_EMAIL = 'renata.alves@convidados.test';
const NEW_VOLUNTEER_EMAIL = 'novo.voluntario@authorization-matrix.test';
const IDEMPOTENCY_KEY = '5eed1649-0000-4000-8000-0000000001de';

interface MinistryInvitationTargets {
  kidsId: string;
  auxiliarRoleId: string;
  /** Bruna Campos's pending Kids Ministry Invitation. */
  ministryInvitationId: string;
  /** Renata Alves's pending admin Church Invitation. */
  churchInvitationId: string;
}

interface InvitationByEmailInput {
  churchId: string;
  email: string;
}

async function churchInvitationIdOf({
  churchId,
  email,
}: InvitationByEmailInput): Promise<string> {
  const [row] = await testDb
    .select({ id: invitation.id })
    .from(invitation)
    .where(
      and(eq(invitation.organizationId, churchId), eq(invitation.email, email)),
    )
    .limit(1);
  if (!row) throw new Error(`No Church Invitation for ${email}.`);
  return row.id;
}

async function ministryInvitationIdOf({
  churchId,
  email,
}: InvitationByEmailInput): Promise<string> {
  const [row] = await testDb
    .select({ id: ministryInvitation.id })
    .from(ministryInvitation)
    .innerJoin(
      invitation,
      eq(invitation.id, ministryInvitation.churchInvitationId),
    )
    .where(
      and(
        eq(ministryInvitation.churchId, churchId),
        eq(invitation.email, email),
      ),
    )
    .limit(1);
  if (!row) throw new Error(`No Ministry Invitation for ${email}.`);
  return row.id;
}

/**
 * Igreja Semente's Ministry Invitations on Kids: the leaders' mint, resend
 * and revoke; the recipient's redemption and Volunteer Transfer pages; and
 * the non-production redemption-debug reads.
 */
export const ministryInvitationRows = defineRowGroup<MinistryInvitationTargets>(
  {
    name: 'Ministry Invitations',
    targets: async ({ seeded }) => {
      const churchId = seeded.church.id;
      const kidsId = await ministryIdOf({ churchId, name: 'Kids' });
      return {
        kidsId,
        auxiliarRoleId: await roleIdOf({
          ministryId: kidsId,
          name: 'Auxiliar',
        }),
        ministryInvitationId: await ministryInvitationIdOf({
          churchId,
          email: KIDS_INVITEE_EMAIL,
        }),
        churchInvitationId: await churchInvitationIdOf({
          churchId,
          email: ADMIN_INVITEE_EMAIL,
        }),
      };
    },
    operations: [
      {
        method: 'POST',
        route: '/api/v1/ministries/{ministryId}/invitations',
        operationId: 'mintMinistryInvitation',
        target: 'a new address, invited to Kids as an Auxiliar',
        request: ({ kidsId, auxiliarRoleId }) => ({
          params: { ministryId: kidsId },
          body: {
            email: NEW_VOLUNTEER_EMAIL,
            ministryAccessLevel: 'volunteer',
            roleIds: [auxiliarRoleId],
          },
        }),
        expected: {
          signedOut: denied(401, 'UNAUTHORIZED'),
          noChurch: denied(403, 'FORBIDDEN'),
          churchOwner: allowed(201),
          churchAdmin: allowed(201),
          ministryAdmin: allowed(201),
          leader: allowed(201),
          member: denied(403, 'FORBIDDEN'),
          financeOnly: denied(403, 'FORBIDDEN'),
          volunteer: denied(403, 'FORBIDDEN'),
          secondChurchAdmin: denied(404, 'NOT_FOUND'),
          staleMembership: denied(403, 'FORBIDDEN'),
        },
      },
      {
        method: 'POST',
        route:
          '/api/v1/ministries/{ministryId}/invitations/{invitationId}/resend',
        operationId: 'resendMinistryInvitation',
        target: "Bruna Campos's pending Kids invitation",
        request: ({ kidsId, ministryInvitationId }) => ({
          params: { ministryId: kidsId, invitationId: ministryInvitationId },
        }),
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
          secondChurchAdmin: denied(404, 'NOT_FOUND'),
          staleMembership: denied(403, 'FORBIDDEN'),
        },
      },
      {
        method: 'POST',
        route:
          '/api/v1/ministries/{ministryId}/invitations/{invitationId}/revoke',
        operationId: 'revokeMinistryInvitation',
        target: "Bruna Campos's pending Kids invitation",
        request: ({ kidsId, ministryInvitationId }) => ({
          params: { ministryId: kidsId, invitationId: ministryInvitationId },
        }),
        expected: {
          signedOut: denied(401, 'UNAUTHORIZED'),
          noChurch: denied(403, 'FORBIDDEN'),
          churchOwner: allowed(204),
          churchAdmin: allowed(204),
          ministryAdmin: allowed(204),
          leader: allowed(204),
          member: denied(403, 'FORBIDDEN'),
          financeOnly: denied(403, 'FORBIDDEN'),
          volunteer: denied(403, 'FORBIDDEN'),
          secondChurchAdmin: denied(404, 'NOT_FOUND'),
          staleMembership: denied(403, 'FORBIDDEN'),
        },
      },
      {
        method: 'GET',
        route: '/api/v1/redemption/ministry/{invitationId}',
        operationId: 'getMinistryInvitationStatus',
        target: "Bruna Campos's pending Kids invitation",
        request: ({ ministryInvitationId }) => ({
          params: { invitationId: ministryInvitationId },
        }),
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
        route: '/api/v1/redemption/ministry/{invitationId}/accept',
        operationId: 'acceptMinistryInvitation',
        target:
          "Bruna Campos's pending Kids invitation, with a forged review token",
        request: ({ ministryInvitationId }) => ({
          params: { invitationId: ministryInvitationId },
          body: {
            idempotencyKey: IDEMPOTENCY_KEY,
            reviewToken: 'forged-token',
          },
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
      {
        method: 'POST',
        route: '/api/v1/redemption/ministry/{invitationId}/decline',
        operationId: 'declineMinistryInvitation',
        target: "Bruna Campos's pending Kids invitation",
        request: ({ ministryInvitationId }) => ({
          params: { invitationId: ministryInvitationId },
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
      {
        method: 'GET',
        route: '/api/v1/redemption/transfer/{invitationId}/preview',
        operationId: 'getVolunteerTransferPreview',
        target: "Bruna Campos's pending Kids invitation",
        request: ({ ministryInvitationId }) => ({
          params: { invitationId: ministryInvitationId },
        }),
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
        route: '/api/v1/redemption/transfer/{invitationId}/confirm',
        operationId: 'confirmVolunteerTransfer',
        target: "Bruna Campos's pending Kids invitation, with a wrong password",
        request: ({ ministryInvitationId }) => ({
          params: { invitationId: ministryInvitationId },
          body: {
            destinationChurchName: 'Igreja Semente',
            password: 'matrix-password-123',
            idempotencyKey: IDEMPOTENCY_KEY,
          },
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
      {
        method: 'GET',
        route: '/api/v1/redemption/church/{invitationId}/debug-code',
        operationId: 'debugGetChurchInvitationVerificationCode',
        target: "Renata Alves's pending admin invitation, with no code sent",
        request: ({ churchInvitationId }) => ({
          params: { invitationId: churchInvitationId },
        }),
        expected: {
          signedOut: denied(404, 'INVITATION_UNAVAILABLE'),
          noChurch: denied(404, 'INVITATION_UNAVAILABLE'),
          churchOwner: denied(404, 'INVITATION_UNAVAILABLE'),
          churchAdmin: denied(404, 'INVITATION_UNAVAILABLE'),
          ministryAdmin: denied(404, 'INVITATION_UNAVAILABLE'),
          leader: denied(404, 'INVITATION_UNAVAILABLE'),
          member: denied(404, 'INVITATION_UNAVAILABLE'),
          financeOnly: denied(404, 'INVITATION_UNAVAILABLE'),
          volunteer: denied(404, 'INVITATION_UNAVAILABLE'),
          secondChurchAdmin: denied(404, 'INVITATION_UNAVAILABLE'),
          staleMembership: denied(404, 'INVITATION_UNAVAILABLE'),
        },
      },
      {
        method: 'GET',
        route: '/api/v1/redemption/debug-invitation-link',
        operationId: 'debugGetInvitationLink',
        // Debug reads take the capture sender's last mail; the seed sent none.
        target: "Bruna Campos's pending Kids invitation, by address",
        request: () => ({ query: { email: KIDS_INVITEE_EMAIL } }),
        expected: {
          signedOut: denied(404, 'INVITATION_UNAVAILABLE'),
          noChurch: denied(404, 'INVITATION_UNAVAILABLE'),
          churchOwner: denied(404, 'INVITATION_UNAVAILABLE'),
          churchAdmin: denied(404, 'INVITATION_UNAVAILABLE'),
          ministryAdmin: denied(404, 'INVITATION_UNAVAILABLE'),
          leader: denied(404, 'INVITATION_UNAVAILABLE'),
          member: denied(404, 'INVITATION_UNAVAILABLE'),
          financeOnly: denied(404, 'INVITATION_UNAVAILABLE'),
          volunteer: denied(404, 'INVITATION_UNAVAILABLE'),
          secondChurchAdmin: denied(404, 'INVITATION_UNAVAILABLE'),
          staleMembership: denied(404, 'INVITATION_UNAVAILABLE'),
        },
      },
    ],
  },
);
