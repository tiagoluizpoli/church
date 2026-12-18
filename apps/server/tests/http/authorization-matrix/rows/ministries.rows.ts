import { sector } from '@church/db';
import { and, eq, isNull } from 'drizzle-orm';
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
import { testDb } from '@/tests/integration/repositories/setup';

/** Sérgio Lacerda: an Intercessão leader of Igreja Semente, not in Kids. */
const CANDIDATE_EMAIL = 'sergio.lacerda@igreja-semente.test';
/** Alice Viana: a Kids Volunteer on no schedule. */
const KIDS_VOLUNTEER_EMAIL = 'alice.viana@igreja-semente.test';
const UNDO_KEY = '5eed1649-0000-4000-8000-0000000000d0';

interface MinistryTargets {
  kidsId: string;
  /** Intercessão: a Ministry the `ministryAdmin` and `leader` personas don't lead. */
  intercessaoId: string;
  candidateMemberId: string;
  kidsMembershipId: string;
  auxiliarRoleId: string;
  maternalSectorId: string;
}

/**
 * Igreja Semente's Ministries: the Ministry itself, its members, Roles,
 * Sectors and default direction, all on Kids, which the `ministryAdmin` and
 * `leader` personas lead.
 */
export const ministryRows = defineRowGroup<MinistryTargets>({
  name: 'Ministries',
  targets: async ({ seeded }) => {
    const churchId = seeded.church.id;
    const kidsId = await ministryIdOf({ churchId, name: 'Kids' });
    const [maternal] = await testDb
      .select({ id: sector.id })
      .from(sector)
      .where(
        and(
          eq(sector.ministryId, kidsId),
          eq(sector.name, 'Maternal'),
          isNull(sector.archivedAt),
        ),
      )
      .limit(1);
    if (!maternal) throw new Error('No Kids Sector Maternal.');
    return {
      kidsId,
      intercessaoId: await ministryIdOf({ churchId, name: 'Intercessão' }),
      candidateMemberId: await churchMemberIdOf({
        email: CANDIDATE_EMAIL,
        churchId,
      }),
      kidsMembershipId: await ministryMembershipIdOf({
        email: KIDS_VOLUNTEER_EMAIL,
        ministryId: kidsId,
      }),
      auxiliarRoleId: await roleIdOf({ ministryId: kidsId, name: 'Auxiliar' }),
      maternalSectorId: maternal.id,
    };
  },
  operations: [
    {
      method: 'GET',
      route: '/api/v1/ministries/',
      operationId: 'listMinistries',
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
      route: '/api/v1/ministries/directory',
      operationId: 'listMinistryDirectory',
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
      method: 'POST',
      route: '/api/v1/ministries/',
      operationId: 'createMinistry',
      target: 'a new Ministry named Matrix',
      request: () => ({ body: { name: 'Matrix' } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(201),
        churchAdmin: allowed(201),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: allowed(201),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}',
      operationId: 'getMinistry',
      target: 'Kids',
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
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
      route: '/api/v1/ministries/{ministryId}',
      operationId: 'renameMinistry',
      target: 'Kids, renamed Kids Matrix',
      request: ({ kidsId }) => ({
        params: { ministryId: kidsId },
        body: { name: 'Kids Matrix' },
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
      method: 'POST',
      route: '/api/v1/ministries/{ministryId}/archive',
      operationId: 'archiveMinistry',
      // Every seeded Ministry is in use: an allowed caller gets the 409.
      target: 'Kids, in use',
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(409, 'MINISTRY_IN_USE'),
        churchAdmin: denied(409, 'MINISTRY_IN_USE'),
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
      route: '/api/v1/admin/ministries/{ministryId}/default-direction',
      operationId: 'setMinistryDefaultDirection',
      target: 'Kids, set to all out',
      request: ({ kidsId }) => ({
        params: { ministryId: kidsId },
        body: { defaultDirection: 'all_out' },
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
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/scheduling/',
      operationId: 'getMinistryScheduling',
      target: "Kids' Volunteer Scheduling part",
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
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
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/scheduling/',
      operationId: 'getMinistryScheduling',
      target:
        "Intercessão's Volunteer Scheduling part, led by neither Kids leader",
      request: ({ intercessaoId }) => ({
        params: { ministryId: intercessaoId },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(404, 'NOT_FOUND'),
        leader: denied(404, 'NOT_FOUND'),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PATCH',
      route: '/api/v1/ministries/{ministryId}/scheduling/',
      operationId: 'updateMinistryScheduling',
      target: 'Kids, switched off',
      request: ({ kidsId }) => ({
        params: { ministryId: kidsId },
        body: { serving: false },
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
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/summary',
      operationId: 'getMinistrySummary',
      target: 'Kids',
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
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
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/members',
      operationId: 'listMinistryMembers',
      target: 'Kids',
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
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
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/members/candidates',
      operationId: 'listMinistryAddCandidates',
      target: 'Kids',
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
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
      method: 'POST',
      route: '/api/v1/ministries/{ministryId}/members',
      operationId: 'addMinistryMember',
      target: 'Sérgio Lacerda, added to Kids as an Auxiliar',
      request: ({ kidsId, candidateMemberId, auxiliarRoleId }) => ({
        params: { ministryId: kidsId },
        body: {
          memberId: candidateMemberId,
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
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/ministries/{ministryId}/members/{membershipId}/undo',
      operationId: 'undoMinistryMemberAdd',
      // No add happened in the case: an allowed caller gets the 409.
      target: "Alice Viana's Kids Membership, with an unknown undo key",
      request: ({ kidsId, kidsMembershipId }) => ({
        params: { ministryId: kidsId, membershipId: kidsMembershipId },
        body: { undoKey: UNDO_KEY },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(409, 'UNDO_WINDOW_CLOSED'),
        churchAdmin: denied(409, 'UNDO_WINDOW_CLOSED'),
        ministryAdmin: denied(409, 'UNDO_WINDOW_CLOSED'),
        leader: denied(409, 'UNDO_WINDOW_CLOSED'),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/roles',
      operationId: 'listMinistryRoles',
      target: 'Kids',
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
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
      method: 'POST',
      route: '/api/v1/ministries/{ministryId}/roles',
      operationId: 'createMinistryRole',
      target: 'a new Kids Role named Matrix',
      request: ({ kidsId }) => ({
        params: { ministryId: kidsId },
        body: { name: 'Matrix' },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(201),
        churchAdmin: allowed(201),
        ministryAdmin: allowed(201),
        leader: allowed(201),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PATCH',
      route: '/api/v1/ministries/{ministryId}/roles/{roleId}',
      operationId: 'renameMinistryRole',
      target: 'Kids Role Auxiliar, renamed Auxiliar Matrix',
      request: ({ kidsId, auxiliarRoleId }) => ({
        params: { ministryId: kidsId, roleId: auxiliarRoleId },
        body: { name: 'Auxiliar Matrix' },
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
      method: 'POST',
      route: '/api/v1/ministries/{ministryId}/roles/{roleId}/archive',
      operationId: 'archiveMinistryRole',
      // Auxiliar is held: an allowed caller gets the 409.
      target: 'Kids Role Auxiliar, in use',
      request: ({ kidsId, auxiliarRoleId }) => ({
        params: { ministryId: kidsId, roleId: auxiliarRoleId },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(409, 'ROLE_IN_USE'),
        churchAdmin: denied(409, 'ROLE_IN_USE'),
        ministryAdmin: denied(409, 'ROLE_IN_USE'),
        leader: denied(409, 'ROLE_IN_USE'),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/ministries/{ministryId}/sectors/',
      operationId: 'listSectors',
      target: 'Kids',
      request: ({ kidsId }) => ({ params: { ministryId: kidsId } }),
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
      method: 'POST',
      route: '/api/v1/ministries/{ministryId}/sectors/',
      operationId: 'createSector',
      target: 'a new Kids Sector named Matrix',
      request: ({ kidsId }) => ({
        params: { ministryId: kidsId },
        body: { name: 'Matrix' },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(201),
        churchAdmin: allowed(201),
        ministryAdmin: allowed(201),
        leader: allowed(201),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PATCH',
      route: '/api/v1/ministries/{ministryId}/sectors/{sectorId}',
      operationId: 'renameSector',
      target: 'Kids Sector Maternal, renamed Maternal Matrix',
      request: ({ kidsId, maternalSectorId }) => ({
        params: { ministryId: kidsId, sectorId: maternalSectorId },
        body: { name: 'Maternal Matrix' },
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
      method: 'POST',
      route: '/api/v1/ministries/{ministryId}/sectors/{sectorId}/archive',
      operationId: 'archiveSector',
      // Maternal is scheduled: an allowed caller gets the 409.
      target: 'Kids Sector Maternal, in use',
      request: ({ kidsId, maternalSectorId }) => ({
        params: { ministryId: kidsId, sectorId: maternalSectorId },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(409, 'SECTOR_IN_USE'),
        churchAdmin: denied(409, 'SECTOR_IN_USE'),
        ministryAdmin: denied(409, 'SECTOR_IN_USE'),
        leader: denied(409, 'SECTOR_IN_USE'),
        member: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
  ],
});
