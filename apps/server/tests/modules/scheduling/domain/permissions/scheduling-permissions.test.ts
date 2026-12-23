import { describe, expect, it } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { AuthorityService } from '@/modules/core/domain/authority/authority-service';
import type {
  AuthorityActor,
  MinistryMembershipFact,
} from '@/modules/core/domain/authority/types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { SchedulingPermissionQuestion } from '@/modules/scheduling/domain/permissions/scheduling-access';

const churchId = ChurchId.from('home');
const worship = MinistryId.from('worship');
const kids = MinistryId.from('kids');
const ana = VolunteerId.from('ana');
const bia = VolunteerId.from('bia');

const membership = (
  accessLevel: MinistryMembershipFact['accessLevel'],
): MinistryMembershipFact => ({
  churchId,
  ministryId: worship,
  accessLevel,
  qualifiedRoleIds: [],
});

/** Volunteer Scheduling on, as in every new Church. */
const SCHEDULING_ON = ['scheduling'];

const actorOf = (facts: Partial<AuthorityActor>): AuthorityActor => ({
  userId: UserId.from('ana-user'),
  volunteerId: ana,
  activeChurchId: churchId,
  churchMembership: {
    churchId,
    memberId: 'member_1',
    accessRoles: [],
    modulesOn: SCHEDULING_ON,
  },
  ministryMemberships: [],
  ...facts,
});

const CALLERS = {
  admin: actorOf({
    volunteerId: null,
    churchMembership: {
      churchId,
      memberId: 'member_1',
      accessRoles: ['admin'],
      modulesOn: SCHEDULING_ON,
    },
  }),
  leader: actorOf({ ministryMemberships: [membership('leader')] }),
  volunteer: actorOf({ ministryMemberships: [membership('volunteer')] }),
  member: actorOf({ volunteerId: null }),
};
type Caller = keyof typeof CALLERS;

const LED = [
  'scheduling:schedules.view',
  'scheduling:schedules.change',
  'scheduling:availability.view',
  'scheduling:availability.change',
  'scheduling:usual-setup.view',
  'scheduling:usual-setup.change',
  'scheduling:swap-requests.view',
  'scheduling:swap-requests.change',
] as const;
const OWN = [
  'scheduling:own-schedule.view',
  'scheduling:own-availability.view',
  'scheduling:own-availability.change',
  'scheduling:own-swap-requests.change',
] as const;

const FORBIDDEN = 'INSUFFICIENT_ACCESS_LEVEL';
const HIDDEN = 'OUTSIDE_SCOPE';
const ALLOWED = undefined;

interface AskInput {
  caller: Caller;
  question: SchedulingPermissionQuestion;
}

/** Why a record is hidden from this caller; undefined when it isn't. */
function refusal({ caller, question }: AskInput): string | undefined {
  const decision = AuthorityService.decide({
    catalog: permissionCatalog,
    actor: CALLERS[caller],
    question,
    scope: 'object',
  });
  return decision.allowed ? undefined : decision.reason;
}

interface AnywhereInput {
  caller: Caller;
  permission: SchedulingPermissionQuestion['permission'];
}

/** Why this caller holds it nowhere; undefined when they hold it somewhere. */
function lack({ caller, permission }: AnywhereInput): string | undefined {
  const decision = AuthorityService.decideAnywhere({
    catalog: permissionCatalog,
    actor: CALLERS[caller],
    permission,
  });
  return decision.allowed ? undefined : decision.reason;
}

describe.each(LED)('%s', (permission) => {
  it.each([
    ['admin', ALLOWED, ALLOWED, ALLOWED],
    ['leader', ALLOWED, ALLOWED, HIDDEN],
    ['volunteer', FORBIDDEN, HIDDEN, HIDDEN],
    ['member', FORBIDDEN, HIDDEN, HIDDEN],
  ] as const)('%s: anywhere, in Worship, in Kids', (caller, anywhere, inWorship, inKids) => {
    const inMinistry = (ministryId: MinistryId) =>
      refusal({
        caller,
        question: { permission, record: { churchId, ministryId } },
      });
    expect(lack({ caller, permission })).toBe(anywhere);
    expect(inMinistry(worship)).toBe(inWorship);
    expect(inMinistry(kids)).toBe(inKids);
  });
});

describe.each(OWN)('%s comes only from serving', (permission) => {
  it.each([
    ['admin', FORBIDDEN, HIDDEN, HIDDEN],
    ['leader', ALLOWED, ALLOWED, HIDDEN],
    ['volunteer', ALLOWED, ALLOWED, HIDDEN],
    ['member', FORBIDDEN, HIDDEN, HIDDEN],
  ] as const)('%s: anywhere, their own, another’s', (caller, anywhere, own, anothers) => {
    const about = (volunteerId: VolunteerId) =>
      refusal({
        caller,
        question: { permission, record: { churchId, volunteerId } },
      });
    expect(lack({ caller, permission })).toBe(anywhere);
    expect(about(ana)).toBe(own);
    expect(about(bia)).toBe(anothers);
  });
});

it('only an admin sets a Ministry’s default direction', () => {
  const permission = 'scheduling:ministry-settings.change';
  const question = {
    permission,
    record: { churchId, ministryId: worship },
  } as const;
  expect(refusal({ caller: 'admin', question })).toBe(ALLOWED);
  for (const caller of ['leader', 'volunteer', 'member'] as const) {
    expect(lack({ caller, permission })).toBe(FORBIDDEN);
    expect(refusal({ caller, question })).toBe(HIDDEN);
  }
});

describe('while Volunteer Scheduling is off', () => {
  const OFF = 'MODULE_OFF';
  const otherChurchId = ChurchId.from('other');
  const offFor = (caller: Caller): AuthorityActor => {
    const actor = CALLERS[caller];
    const { churchMembership } = actor;
    if (!churchMembership) throw new Error(`${caller} has no membership`);
    return {
      ...actor,
      churchMembership: { ...churchMembership, modulesOn: [] },
    };
  };
  const CALLER_NAMES = Object.keys(CALLERS) as Caller[];

  it.each(
    CALLER_NAMES,
  )('refuses %s every Scheduling permission, before the record is looked at', (caller) => {
    const actor = offFor(caller);
    for (const permission of [...LED, ...OWN]) {
      expect(
        AuthorityService.decideAnywhere({
          catalog: permissionCatalog,
          actor,
          permission,
        }),
      ).toEqual({ allowed: false, reason: OFF });
      for (const record of [
        { churchId, ministryId: worship, volunteerId: ana },
        { churchId: otherChurchId, ministryId: kids, volunteerId: bia },
      ]) {
        const question = { permission, record } as SchedulingPermissionQuestion;
        expect(
          AuthorityService.decide({
            catalog: permissionCatalog,
            actor,
            question,
            scope: 'object',
          }),
        ).toEqual({ allowed: false, reason: OFF });
      }
    }
  });

  it.each(
    CALLER_NAMES,
  )('leaves %s no Scheduling permission in their access, and Core and Billing as with it on', (caller) => {
    const on = AuthorityService.accessOf({
      catalog: permissionCatalog,
      actor: CALLERS[caller],
    });
    const off = AuthorityService.accessOf({
      catalog: permissionCatalog,
      actor: offFor(caller),
    });
    for (const permission of [...LED, ...OWN]) {
      expect(off.conditionsFor({ permission })).toEqual([]);
    }
    const permissions = [...permissionCatalog.permissions.keys()] as Array<
      SchedulingPermissionQuestion['permission']
    >;
    for (const permission of permissions) {
      if (permission.startsWith('scheduling:')) continue;
      expect(off.conditionsFor({ permission })).toEqual(
        on.conditionsFor({ permission }),
      );
    }
  });

  it('still lets an admin do what Core lets them', () => {
    expect(
      AuthorityService.decide({
        catalog: permissionCatalog,
        actor: offFor('admin'),
        question: {
          permission: 'core:calendar.change',
          record: { churchId },
        },
      }),
    ).toEqual({ allowed: true });
  });

  it('answers no Church Membership and a stale one as with it on', () => {
    const permission = 'scheduling:schedules.view';
    const noMembership = { ...offFor('admin'), churchMembership: null };
    const stale = {
      ...offFor('admin'),
      activeChurchId: otherChurchId,
    };
    const reasonOf = (actor: AuthorityActor) =>
      AuthorityService.decideAnywhere({
        catalog: permissionCatalog,
        actor,
        permission,
      });
    expect(reasonOf(noMembership)).toEqual({
      allowed: false,
      reason: 'NO_CHURCH_MEMBERSHIP',
    });
    expect(reasonOf(stale)).toEqual({
      allowed: false,
      reason: 'STALE_CHURCH_MEMBERSHIP',
    });
  });
});
