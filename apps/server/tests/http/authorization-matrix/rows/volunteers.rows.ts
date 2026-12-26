import {
  assignment,
  availabilityCheck,
  ministryMembership,
  shift,
  user,
  volunteer,
} from '@church/db';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import { ministryIdOf } from '@/tests/http/authorization-matrix/seeded-targets';
import { testDb } from '@/tests/integration/repositories/setup';

/** Rafael Moura: the `volunteer` persona, a Kids Volunteer. */
const VOLUNTEER_EMAIL = 'rafael.moura@igreja-semente.test';

interface VolunteerTargets {
  kidsId: string;
  /** Kids' published Cycle holding the Swap requests. */
  cycleId: string;
  assignmentId: string;
  checkId: string;
}

/**
 * The Volunteer's own pages in Igreja Semente: the dashboard, schedules,
 * one Assignment and the availability checks, all of Rafael Moura's.
 */
export const volunteerRows = defineRowGroup<VolunteerTargets>({
  name: 'Volunteers',
  targets: async ({ seeded }) => {
    const kidsId = await ministryIdOf({
      churchId: seeded.church.id,
      name: 'Kids',
    });
    const cycleId = seeded.swapBoardCycle.id;
    const [assigned] = await testDb
      .select({ id: assignment.id })
      .from(assignment)
      .innerJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .innerJoin(user, eq(user.id, volunteer.userId))
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .where(eq(user.email, VOLUNTEER_EMAIL))
      .orderBy(asc(assignment.id))
      .limit(1);
    if (!assigned) throw new Error(`No Assignment of ${VOLUNTEER_EMAIL}.`);
    const [check] = await testDb
      .select({ id: availabilityCheck.id })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .innerJoin(user, eq(user.id, volunteer.userId))
      .where(
        and(
          eq(user.email, VOLUNTEER_EMAIL),
          eq(ministryMembership.ministryId, kidsId),
        ),
      )
      .orderBy(desc(availabilityCheck.createdAt))
      .limit(1);
    if (!check) throw new Error(`No availability check of ${VOLUNTEER_EMAIL}.`);
    return { kidsId, cycleId, assignmentId: assigned.id, checkId: check.id };
  },
  operations: [
    {
      method: 'GET',
      route: '/api/v1/volunteer/dashboard',
      operationId: 'getVolunteerDashboard',
      target: "the caller's own Volunteer",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: allowed(200),
        secondChurchAdmin: denied(403, 'FORBIDDEN'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/volunteer/schedule',
      operationId: 'getPublishedVolunteerSchedule',
      target: "the caller's own published schedule",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: allowed(200),
        secondChurchAdmin: denied(403, 'FORBIDDEN'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/volunteer/assignments/{assignmentId}',
      operationId: 'getAssignmentDetail',
      target: 'one of Rafael Moura’s Assignments',
      request: ({ assignmentId }) => ({ params: { assignmentId } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(404, 'NOT_FOUND'),
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: denied(404, 'NOT_FOUND'),
        leader: denied(404, 'NOT_FOUND'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: allowed(200),
        secondChurchAdmin: denied(403, 'FORBIDDEN'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/volunteer/ministries/{ministryId}/schedule',
      operationId: 'getMinistrySchedule',
      target: "Kids' published swap-board Cycle",
      request: ({ kidsId, cycleId }) => ({
        params: { ministryId: kidsId },
        query: { cycleId },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: allowed(200),
        secondChurchAdmin: denied(403, 'FORBIDDEN'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/volunteer/availability-checks',
      operationId: 'listAvailabilityChecks',
      target: "the caller's own availability checks",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: allowed(200),
        secondChurchAdmin: denied(403, 'FORBIDDEN'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/volunteer/availability-checks/{checkId}',
      operationId: 'getAvailabilityCheck',
      target: "Rafael Moura's latest Kids availability check",
      request: ({ checkId }) => ({ params: { checkId } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(404, 'NOT_FOUND'),
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: denied(404, 'NOT_FOUND'),
        leader: denied(404, 'NOT_FOUND'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: allowed(200),
        secondChurchAdmin: denied(403, 'FORBIDDEN'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PUT',
      route: '/api/v1/volunteer/availability-checks/{checkId}/answer',
      operationId: 'answerAvailabilityCheck',
      target:
        "Rafael Moura's latest Kids availability check, answered with none",
      request: ({ checkId }) => ({
        params: { checkId },
        body: { shiftIds: [] },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: denied(404, 'NOT_FOUND'),
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: denied(404, 'NOT_FOUND'),
        leader: denied(404, 'NOT_FOUND'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: allowed(200),
        secondChurchAdmin: denied(403, 'FORBIDDEN'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
  ],
});
