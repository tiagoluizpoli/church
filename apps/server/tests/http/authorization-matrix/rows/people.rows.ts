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

interface PeopleTargets {
  memberId: string;
  ownerMemberId: string;
  kidsMembershipId: string;
  kidsRoleId: string;
}

/** Igreja Semente's people (Pessoas): Church Members and their access. */
export const peopleRows = defineRowGroup<PeopleTargets>({
  name: 'members',
  targets: async ({ seeded }) => {
    const churchId = seeded.church.id;
    const kidsId = await ministryIdOf({ churchId, name: 'Kids' });
    return {
      memberId: await churchMemberIdOf({ email: PERSON_EMAIL, churchId }),
      ownerMemberId: await churchMemberIdOf({ email: OWNER_EMAIL, churchId }),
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
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PATCH',
      route: '/api/v1/people/{memberId}/church-access',
      operationId: 'changeChurchAccess',
      target: 'Alice Viana, made a ChurchAdmin',
      request: ({ memberId }) => ({
        params: { memberId },
        body: { accessLevel: 'admin' },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PATCH',
      route: '/api/v1/people/{memberId}/church-access',
      operationId: 'changeChurchAccess',
      target: 'Helena Duarte, the Owner, made a plain member',
      request: ({ ownerMemberId }) => ({
        params: { memberId: ownerMemberId },
        body: { accessLevel: 'member' },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(409, 'CHURCH_OWNER_ROLE_FIXED'),
        churchAdmin: denied(409, 'CHURCH_OWNER_ROLE_FIXED'),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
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
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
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
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
  ],
});
