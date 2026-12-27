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
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';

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
  churchMembership: churchMembershipFact({
    churchId,
    memberId: 'member_1',
    accessRoles: [],
    modulesOn: SCHEDULING_ON,
  }),
  ministryMemberships: [],
  ...facts,
});

const CALLERS = {
  admin: actorOf({
    volunteerId: null,
    churchMembership: churchMembershipFact({
      churchId,
      memberId: 'member_1',
      accessRoles: ['admin'],
      modulesOn: SCHEDULING_ON,
    }),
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
  'scheduling:ministry-minutes.change',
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

it('only an admin sets a Ministry’s default direction, and whether it serves', () => {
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

describe('while Volunteer Scheduling is locked', () => {
  const LOCKED = 'MODULE_LOCKED';
  const lockedFor = (caller: Caller, modulesOn = SCHEDULING_ON) => {
    const actor = CALLERS[caller];
    const { churchMembership } = actor;
    if (!churchMembership) throw new Error(`${caller} has no membership`);
    return {
      ...actor,
      churchMembership: {
        ...churchMembership,
        modulesOn,
        modulesLocked: ['scheduling'],
      },
    };
  };
  const CALLER_NAMES = Object.keys(CALLERS) as Caller[];
  const SCHEDULING = [...LED, ...OWN];
  const kindOf = (permission: string) =>
    permissionCatalog.permissions.get(permission)?.kind;
  const CHANGES = SCHEDULING.filter((name) => kindOf(name) === 'change');
  const READS = SCHEDULING.filter((name) => kindOf(name) === 'read');

  it('knows a kind for every Scheduling permission it checks', () => {
    expect(CHANGES.length + READS.length).toBe(SCHEDULING.length);
    expect(CHANGES.length).toBeGreaterThan(0);
    expect(READS.length).toBeGreaterThan(0);
  });

  it.each(
    CALLER_NAMES,
  )('refuses %s every Scheduling change before it is asked, and answers every read as with it on', (caller) => {
    const locked = lockedFor(caller);
    const records = [
      { churchId, ministryId: worship, volunteerId: ana },
      { churchId, ministryId: kids, volunteerId: bia },
    ];
    for (const permission of SCHEDULING) {
      const anywhere = (actor: AuthorityActor) =>
        AuthorityService.decideAnywhere({
          catalog: permissionCatalog,
          actor,
          permission,
        });
      const decide = (actor: AuthorityActor, record: (typeof records)[0]) =>
        AuthorityService.decide({
          catalog: permissionCatalog,
          actor,
          question: { permission, record } as SchedulingPermissionQuestion,
          scope: 'object',
        });
      if (kindOf(permission) === 'change') {
        expect(anywhere(locked)).toEqual({ allowed: false, reason: LOCKED });
        for (const record of records) {
          expect(decide(locked, record)).toEqual({
            allowed: false,
            reason: LOCKED,
          });
        }
      } else {
        expect(anywhere(locked)).toEqual(anywhere(CALLERS[caller]));
        for (const record of records) {
          expect(decide(locked, record)).toEqual(
            decide(CALLERS[caller], record),
          );
        }
      }
    }
  });

  it('answers MODULE_OFF, not MODULE_LOCKED, for a Module that is off', () => {
    const offAndLocked = lockedFor('admin', []);
    for (const permission of CHANGES) {
      expect(
        AuthorityService.decideAnywhere({
          catalog: permissionCatalog,
          actor: offAndLocked,
          permission,
        }),
      ).toEqual({ allowed: false, reason: 'MODULE_OFF' });
    }
  });

  it.each(
    CALLER_NAMES,
  )('leaves %s no Scheduling change in their access, and every read, Core and Billing as with it on', (caller) => {
    const on = AuthorityService.sentAccessOf({
      catalog: permissionCatalog,
      actor: CALLERS[caller],
    });
    const locked = AuthorityService.sentAccessOf({
      catalog: permissionCatalog,
      actor: lockedFor(caller),
    });
    const permissions = [...permissionCatalog.permissions.keys()] as Array<
      SchedulingPermissionQuestion['permission']
    >;
    for (const permission of permissions) {
      const isSchedulingChange =
        permission.startsWith('scheduling:') && kindOf(permission) === 'change';
      expect(locked.conditionsFor({ permission })).toEqual(
        isSchedulingChange ? [] : on.conditionsFor({ permission }),
      );
    }
    // The rules sent to the browser: the same filter.
    const sent = locked.toRules({ scopeId: churchId });
    const sentNames = [
      ...sent.held.map(({ permission }) => permission),
      ...sent.own,
    ];
    const changes = new Set<string>(CHANGES);
    expect(sentNames.filter((name) => changes.has(name))).toEqual([]);
  });

  it('still lets an admin do what Core lets them', () => {
    expect(
      AuthorityService.decide({
        catalog: permissionCatalog,
        actor: lockedFor('admin'),
        question: {
          permission: 'core:calendar.change',
          record: { churchId },
        },
      }),
    ).toEqual({ allowed: true });
  });
});
