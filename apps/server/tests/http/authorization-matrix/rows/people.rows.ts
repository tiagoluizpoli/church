import { db, member, ownershipTransfer } from '@church/db';
import { eq } from 'drizzle-orm';
import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import {
  churchMemberIdOf,
  ministryIdOf,
  ministryMembershipIdOf,
  roleIdOf,
} from '@/tests/http/authorization-matrix/seeded-targets';

/**
 * Alice Viana: a Kids Volunteer of Igreja Semente, led by Natália and Otávio,
 * and on no schedule, so ending her Kids Membership hits no upcoming
 * Assignment.
 */
const PERSON_EMAIL = 'alice.viana@igreja-semente.test';

/** Helena Duarte, the Owner of Igreja Semente. */
const OWNER_EMAIL = 'helena.duarte@igreja-semente.test';

/** Sílvia Tavares, the `churchAdmin` persona: an Admin. */
const ADMIN_EMAIL = 'silvia.tavares@igreja-semente.test';

/** Otávio Guimarães, the `leader` persona: one of the two Kids leaders. */
const LEADER_EMAIL = 'otavio.guimaraes@igreja-semente.test';

/** The `financeOnly` persona, built by the matrix: Financeiro and nothing else. */
const FINANCE_EMAIL = 'finance.only@authorization-matrix.test';

/** Who refuses what on every Access Role row: everyone but the named. */
const REFUSED_ACCESS_ROLE = {
  signedOut: denied(401, 'UNAUTHORIZED'),
  noChurch: denied(403, 'FORBIDDEN'),
  churchOwner: denied(403, 'FORBIDDEN'),
  churchAdmin: denied(403, 'FORBIDDEN'),
  ministryAdmin: denied(403, 'FORBIDDEN'),
  leader: denied(403, 'FORBIDDEN'),
  member: denied(403, 'FORBIDDEN'),
  volunteer: denied(403, 'FORBIDDEN'),
  secondChurchAdmin: denied(404, 'NOT_FOUND'),
  staleMembership: denied(403, 'FORBIDDEN'),
  financeOnly: denied(403, 'FORBIDDEN'),
} as const;

/** The pending Ownership Transfer the cancel rows arrange. */
const TRANSFER_ID = 'a1744000-0000-4000-8000-000000000001';
const FAR_AHEAD = new Date('2100-01-01T00:00:00.000Z');

async function userIdOf(memberId: string): Promise<string> {
  const [row] = await db
    .select({ userId: member.userId })
    .from(member)
    .where(eq(member.id, memberId));
  if (!row) throw new Error(`No Church Membership ${memberId}.`);
  return row.userId;
}

interface PeopleTargets {
  churchId: string;
  memberId: string;
  ownerMemberId: string;
  adminMemberId: string;
  leaderMemberId: string;
  financeMemberId: string;
  kidsMembershipId: string;
  leaderKidsMembershipId: string;
  kidsRoleId: string;
}

/** Igreja Semente's people (Pessoas): Church Members and their access. */
export const peopleRows = defineRowGroup<PeopleTargets>({
  name: 'members',
  targets: async ({ seeded }) => {
    const churchId = seeded.church.id;
    const kidsId = await ministryIdOf({ churchId, name: 'Kids' });
    return {
      churchId,
      memberId: await churchMemberIdOf({ email: PERSON_EMAIL, churchId }),
      ownerMemberId: await churchMemberIdOf({ email: OWNER_EMAIL, churchId }),
      adminMemberId: await churchMemberIdOf({ email: ADMIN_EMAIL, churchId }),
      leaderMemberId: await churchMemberIdOf({ email: LEADER_EMAIL, churchId }),
      financeMemberId: await churchMemberIdOf({
        email: FINANCE_EMAIL,
        churchId,
      }),
      leaderKidsMembershipId: await ministryMembershipIdOf({
        email: LEADER_EMAIL,
        ministryId: kidsId,
      }),
      kidsMembershipId: await ministryMembershipIdOf({
        email: PERSON_EMAIL,
        ministryId: kidsId,
      }),
      kidsRoleId: await roleIdOf({ ministryId: kidsId, name: 'Auxiliar' }),
    };
  },
  operations: [
    {
      method: 'GET',
      route: '/api/v1/people/',
      operationId: 'listPeople',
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
      route: '/api/v1/people/{memberId}',
      operationId: 'getPerson',
      target: 'Alice Viana in Igreja Semente',
      request: ({ memberId }) => ({ params: { memberId } }),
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
      route: '/api/v1/people/{memberId}/access-roles',
      operationId: 'grantAccessRole',
      target: 'Alice Viana, given Administrador',
      request: ({ memberId }) => ({
        params: { memberId },
        body: { role: 'admin', ministryId: null },
      }),
      expected: {
        ...REFUSED_ACCESS_ROLE,
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/people/{memberId}/access-roles',
      operationId: 'grantAccessRole',
      target: 'Alice Viana, given Financeiro',
      request: ({ memberId }) => ({
        params: { memberId },
        body: { role: 'finance', ministryId: null },
      }),
      expected: { ...REFUSED_ACCESS_ROLE, churchOwner: allowed(200) },
    },
    {
      method: 'POST',
      route: '/api/v1/people/{memberId}/access-roles',
      operationId: 'grantAccessRole',
      target: 'Sílvia Tavares, an Admin, given Administrador again',
      request: ({ adminMemberId }) => ({
        params: { memberId: adminMemberId },
        body: { role: 'admin', ministryId: null },
      }),
      // Nobody gives themselves Administrador, even one they hold.
      expected: { ...REFUSED_ACCESS_ROLE, churchOwner: allowed(200) },
    },
    {
      method: 'POST',
      route: '/api/v1/people/{memberId}/access-roles',
      operationId: 'grantAccessRole',
      target: 'Helena Duarte, the Owner, given Financeiro',
      request: ({ ownerMemberId }) => ({
        params: { memberId: ownerMemberId },
        body: { role: 'finance', ministryId: null },
      }),
      // Nobody gives themselves Financeiro, the Owner included.
      expected: REFUSED_ACCESS_ROLE,
    },
    {
      method: 'DELETE',
      route: '/api/v1/people/{memberId}/access-roles',
      operationId: 'revokeAccessRole',
      target: "Sílvia Tavares's Administrador",
      request: ({ adminMemberId }) => ({
        params: { memberId: adminMemberId },
        body: { role: 'admin', ministryId: null },
      }),
      // Sílvia drops her own.
      expected: {
        ...REFUSED_ACCESS_ROLE,
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
      },
    },
    {
      method: 'DELETE',
      route: '/api/v1/people/{memberId}/access-roles',
      operationId: 'revokeAccessRole',
      target: "the Finance-only persona's Financeiro",
      request: ({ financeMemberId }) => ({
        params: { memberId: financeMemberId },
        body: { role: 'finance', ministryId: null },
      }),
      // The holder drops their own; an Admin never takes Financeiro away.
      expected: {
        ...REFUSED_ACCESS_ROLE,
        churchOwner: allowed(200),
        financeOnly: allowed(200),
      },
    },
    {
      method: 'DELETE',
      route: '/api/v1/people/{memberId}/access-roles',
      operationId: 'revokeAccessRole',
      target: "Helena Duarte's Owner role",
      request: ({ ownerMemberId }) => ({
        params: { memberId: ownerMemberId },
        body: { role: 'owner', ministryId: null },
      }),
      expected: {
        ...REFUSED_ACCESS_ROLE,
        churchOwner: denied(409, 'CHURCH_OWNER_ROLE_FIXED'),
        churchAdmin: denied(409, 'CHURCH_OWNER_ROLE_FIXED'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/people/ownership-transfer',
      operationId: 'getOwnOwnershipTransfer',
      target: "the caller's own part in a waiting transfer",
      request: () => ({}),
      // Everybody may ask; only the Owner and the receiver are told of one.
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/people/{memberId}/ownership-transfer',
      operationId: 'startOwnershipTransfer',
      target: 'Igreja Semente, handed to Alice Viana',
      request: ({ memberId }) => ({ params: { memberId } }),
      // The Owner's alone: an Admin may not.
      expected: { ...REFUSED_ACCESS_ROLE, churchOwner: allowed(201) },
    },
    {
      method: 'POST',
      route: '/api/v1/people/{memberId}/ownership-transfer',
      operationId: 'startOwnershipTransfer',
      target: 'Igreja Semente, handed to Sílvia Tavares, an Admin',
      request: ({ adminMemberId }) => ({ params: { memberId: adminMemberId } }),
      expected: { ...REFUSED_ACCESS_ROLE, churchOwner: allowed(201) },
    },
    {
      method: 'DELETE',
      route: '/api/v1/people/{memberId}/ownership-transfer/{transferId}',
      operationId: 'cancelOwnershipTransfer',
      target: 'the pending transfer of Igreja Semente to Sílvia Tavares',
      arrange: async ({ churchId, ownerMemberId, adminMemberId }) => {
        await db.insert(ownershipTransfer).values({
          id: TRANSFER_ID,
          churchId,
          requestedById: await userIdOf(ownerMemberId),
          receiverId: await userIdOf(adminMemberId),
          requestedAt: new Date(),
          effectiveAt: FAR_AHEAD,
        });
      },
      request: ({ adminMemberId }) => ({
        params: { memberId: adminMemberId, transferId: TRANSFER_ID },
      }),
      // Not even Sílvia, the Admin who receives it, may.
      expected: { ...REFUSED_ACCESS_ROLE, churchOwner: allowed(204) },
    },
    {
      method: 'PUT',
      route:
        '/api/v1/people/{memberId}/ministry-memberships/{membershipId}/roles',
      operationId: 'setMinistryRoles',
      target: "Alice Viana's Kids Membership, set to Auxiliar",
      request: ({ memberId, kidsMembershipId, kidsRoleId }) => ({
        params: { memberId, membershipId: kidsMembershipId },
        body: { roleIds: [kidsRoleId] },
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
      method: 'PATCH',
      route:
        '/api/v1/people/{memberId}/ministry-memberships/{membershipId}/access',
      operationId: 'changeMinistryAccess',
      target: "Alice Viana's Kids Membership, made a leader",
      request: ({ memberId, kidsMembershipId }) => ({
        params: { memberId, membershipId: kidsMembershipId },
        body: { accessLevel: 'leader' },
      }),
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
      method: 'PATCH',
      route:
        '/api/v1/people/{memberId}/ministry-memberships/{membershipId}/access',
      operationId: 'changeMinistryAccess',
      target:
        "Otávio Guimarães's Kids leadership, stepped down keeping his Roles",
      request: ({ leaderMemberId, leaderKidsMembershipId }) => ({
        params: {
          memberId: leaderMemberId,
          membershipId: leaderKidsMembershipId,
        },
        body: { accessLevel: 'volunteer' },
      }),
      // Otávio steps down; Natália, the other Kids leader, may not lower him.
      expected: {
        ...REFUSED_ACCESS_ROLE,
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        leader: allowed(200),
      },
    },
    {
      method: 'DELETE',
      route: '/api/v1/people/{memberId}/ministry-memberships/{membershipId}',
      operationId: 'endMinistryMembership',
      target: "Alice Viana's Kids Membership",
      request: ({ memberId, kidsMembershipId }) => ({
        params: { memberId, membershipId: kidsMembershipId },
        body: {},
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
  ],
});
