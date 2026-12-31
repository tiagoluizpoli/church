import type {
  HeldRole,
  PermissionCatalog,
  PermissionKind,
} from '@lunalabs/permissions';
import { describe, expect, it } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import type {
  ChurchHeldRole,
  ChurchRecords,
} from '@/main/di/permission-catalog.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { CoreAccess } from '@/modules/core/domain/permissions/core-access';

type Permission = keyof ChurchRecords;
type Role = ChurchHeldRole['role'];

const churchId = ChurchId.from('semente');
const otherChurchId = ChurchId.from('videira');
const ministryId = MinistryId.from('louvor');
const otherMinistryId = MinistryId.from('recepcao');
const userId = UserId.from('ana-user');
const otherUserId = UserId.from('bia-user');
const volunteerId = VolunteerId.from('ana-volunteer');
const otherVolunteerId = VolunteerId.from('bia-volunteer');

const ana = { churchId, ministryId, userId, volunteerId };

const accessOf = (role: Role) =>
  permissionCatalog.accessFor({ heldRoles: [{ role, facts: ana }] });

const OWNER_ONLY = ['owner'] as const;
const ADMIN = ['owner', 'admin'] as const;
const LEADER = ['owner', 'admin', 'ministry-leader'] as const;
const BILLS = ['owner', 'finance'] as const;
const VOLUNTEER = ['volunteer'] as const;
const MEMBER = ['member'] as const;
const ROLES: Role[] = [
  'owner',
  'admin',
  'finance',
  'ministry-leader',
  'volunteer',
  'member',
];

const inChurch = { churchId };
const inMinistry = { churchId, ministryId };
const ownAsVolunteer = { churchId, volunteerId };

/** The tables of spec #1543: "Who holds what" and "Every operation". */
const TABLE: {
  [P in Permission]: {
    kind: PermissionKind;
    who: readonly Role[];
    /** One every holder may act on. */
    record: ChurchRecords[P];
  };
} = {
  'core:church-settings.view': { kind: 'read', who: ADMIN, record: inChurch },
  'core:church-settings.change': {
    kind: 'change',
    who: ADMIN,
    record: inChurch,
  },
  'core:modules.view': { kind: 'read', who: ADMIN, record: inChurch },
  'core:modules.change': { kind: 'change', who: ADMIN, record: inChurch },
  'core:calendar.view': { kind: 'read', who: ADMIN, record: inChurch },
  'core:calendar.change': { kind: 'change', who: ADMIN, record: inChurch },
  'core:event-templates.view': { kind: 'read', who: ADMIN, record: inChurch },
  'core:event-templates.change': {
    kind: 'change',
    who: ADMIN,
    record: inChurch,
  },
  'core:ministries.view': { kind: 'read', who: LEADER, record: inMinistry },
  'core:ministries.change': { kind: 'change', who: ADMIN, record: inChurch },
  'core:ministry-structure.view': {
    kind: 'read',
    who: LEADER,
    record: inMinistry,
  },
  'core:ministry-structure.change': {
    kind: 'change',
    who: LEADER,
    record: inMinistry,
  },
  'core:ministry-members.view': {
    kind: 'read',
    who: LEADER,
    record: inMinistry,
  },
  'core:ministry-members.change': {
    kind: 'change',
    who: LEADER,
    record: {
      ...inMinistry,
      subjectUserId: otherUserId,
      ministryAccessLevel: 'volunteer',
      operation: 'editRoles',
    },
  },
  'core:people.view': { kind: 'read', who: LEADER, record: inMinistry },
  'core:access-roles.change': {
    kind: 'change',
    who: ADMIN,
    record: { churchId, accessRole: 'admin', ministryId: null, isSelf: false },
  },
  'core:own-access-roles.change': {
    kind: 'change',
    who: MEMBER,
    record: { churchId, accessRole: 'admin', ministryId: null, isSelf: true },
  },
  'core:ownership.change': {
    kind: 'change',
    who: OWNER_ONLY,
    record: inChurch,
  },
  'core:invitations.view': { kind: 'read', who: LEADER, record: inMinistry },
  'core:invitations.change': {
    kind: 'change',
    who: LEADER,
    record: { ...inMinistry, ministryAccessLevel: 'volunteer' },
  },
  'core:own-notifications.view': {
    kind: 'read',
    who: MEMBER,
    record: { churchId, userId },
  },
  'core:own-notifications.change': {
    kind: 'change',
    who: MEMBER,
    record: { churchId, userId },
  },
  'core:own-dashboard.view': {
    kind: 'read',
    who: VOLUNTEER,
    record: ownAsVolunteer,
  },
  'scheduling:schedules.view': {
    kind: 'read',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:schedules.change': {
    kind: 'change',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:availability.view': {
    kind: 'read',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:availability.change': {
    kind: 'change',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:usual-setup.view': {
    kind: 'read',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:usual-setup.change': {
    kind: 'change',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:swap-requests.view': {
    kind: 'read',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:swap-requests.change': {
    kind: 'change',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:ministry-settings.change': {
    kind: 'change',
    who: ADMIN,
    record: inMinistry,
  },
  'scheduling:ministry-minutes.change': {
    kind: 'change',
    who: LEADER,
    record: inMinistry,
  },
  'scheduling:own-schedule.view': {
    kind: 'read',
    who: VOLUNTEER,
    record: ownAsVolunteer,
  },
  'scheduling:own-availability.view': {
    kind: 'read',
    who: VOLUNTEER,
    record: ownAsVolunteer,
  },
  'scheduling:own-availability.change': {
    kind: 'change',
    who: VOLUNTEER,
    record: ownAsVolunteer,
  },
  'scheduling:own-swap-requests.change': {
    kind: 'change',
    who: VOLUNTEER,
    record: ownAsVolunteer,
  },
  'billing:bills.view': { kind: 'read', who: BILLS, record: inChurch },
  'billing:bills.change': { kind: 'change', who: BILLS, record: inChurch },
};

const PERMISSIONS = Object.keys(TABLE) as Permission[];

describe('who holds what', () => {
  it('declares the 39 permissions of the specs and no other', () => {
    expect(PERMISSIONS).toHaveLength(39);
    expect([...permissionCatalog.permissions.keys()].toSorted()).toEqual(
      PERMISSIONS.toSorted(),
    );
  });

  it.each(PERMISSIONS)('%s', (permission) => {
    const { kind, who, record } = TABLE[permission];
    const elsewhere = { ...record, churchId: otherChurchId };
    const holdsAnywhere = (role: Role) => {
      try {
        accessOf(role).requireAnywhere({ permission });
        return true;
      } catch {
        return false;
      }
    };

    expect(permissionCatalog.permissions.get(permission)?.kind).toBe(kind);
    expect(
      ROLES.filter((role) => accessOf(role).can({ permission, record })),
    ).toEqual(who);
    expect(ROLES.filter(holdsAnywhere)).toEqual(who);
    expect(
      ROLES.filter((role) =>
        accessOf(role).can({ permission, record: elsewhere }),
      ),
    ).toEqual([]);
  });

  it('gives a person without a role nothing', () => {
    const nobody = permissionCatalog.accessFor({ heldRoles: [] });

    expect(
      PERMISSIONS.filter((permission) =>
        nobody.can({ permission, record: TABLE[permission].record }),
      ),
    ).toEqual([]);
  });

  it('never gives an Owner or an Admin what only serving or being a Member gives, even about themselves', () => {
    const own = PERMISSIONS.filter(
      (permission) =>
        permissionCatalog.permissions.get(permission)?.source === 'fact',
    );

    expect(own).toEqual([
      'core:own-access-roles.change',
      'core:own-notifications.view',
      'core:own-notifications.change',
      'core:own-dashboard.view',
      'scheduling:own-schedule.view',
      'scheduling:own-availability.view',
      'scheduling:own-availability.change',
      'scheduling:own-swap-requests.change',
    ]);
    for (const role of ADMIN) {
      const access = accessOf(role);
      expect(
        own.filter((permission) =>
          access.can({ permission, record: TABLE[permission].record }),
        ),
      ).toEqual([]);
    }
  });
});

describe('the limits of a Ministry Leader', () => {
  const leader = accessOf('ministry-leader');

  it.each(
    PERMISSIONS.filter((permission) => TABLE[permission].who === LEADER),
  )('%s stops at the Ministries they lead', (permission) => {
    const record = {
      ...TABLE[permission].record,
      ministryId: otherMinistryId,
    };

    expect(leader.can({ permission, record })).toBe(false);
  });

  it.each([
    { operation: 'add', level: 'volunteer', subject: otherUserId, yes: true },
    { operation: 'add', level: 'leader', subject: otherUserId, yes: false },
    { operation: 'add', level: 'leader', subject: userId, yes: false },
    {
      operation: 'endMembership',
      level: 'volunteer',
      subject: otherUserId,
      yes: true,
    },
    {
      operation: 'endMembership',
      level: 'leader',
      subject: otherUserId,
      yes: false,
    },
    {
      operation: 'endMembership',
      level: 'leader',
      subject: userId,
      yes: false,
    },
    {
      operation: 'editRoles',
      level: 'volunteer',
      subject: otherUserId,
      yes: true,
    },
    {
      operation: 'editRoles',
      level: 'leader',
      subject: otherUserId,
      yes: false,
    },
    { operation: 'editRoles', level: 'leader', subject: userId, yes: true },
  ] as const)('members: $operation, a $level, $subject: $yes', ({
    operation,
    level,
    subject,
    yes,
  }) => {
    expect(
      leader.can({
        permission: 'core:ministry-members.change',
        record: {
          ...inMinistry,
          operation,
          ministryAccessLevel: level,
          subjectUserId: subject,
        },
      }),
    ).toBe(yes);
  });

  it('sees a person only through a Ministry they lead', () => {
    const permission = 'core:people.view';
    const inNoMinistry = { churchId, ministryId: null };

    expect(leader.can({ permission, record: inNoMinistry })).toBe(false);
    expect(accessOf('admin').can({ permission, record: inNoMinistry })).toBe(
      true,
    );
  });

  it('sees a Ministry Invitation, never an admin one', () => {
    const permission = 'core:invitations.view';

    expect(leader.can({ permission, record: inMinistry })).toBe(true);
    expect(
      leader.can({ permission, record: { churchId, ministryId: null } }),
    ).toBe(false);
    expect(
      accessOf('admin').can({
        permission,
        record: { churchId, ministryId: null },
      }),
    ).toBe(true);
  });

  it('sends, re-sends and revokes only volunteer-level Ministry Invitations', () => {
    const permission = 'core:invitations.change';
    const leaderOffer = {
      ...inMinistry,
      ministryAccessLevel: 'leader',
    } as const;
    const adminOffer = {
      churchId,
      ministryId: null,
      ministryAccessLevel: null,
    };

    expect(leader.can({ permission, record: leaderOffer })).toBe(false);
    expect(leader.can({ permission, record: adminOffer })).toBe(false);
    expect(accessOf('admin').can({ permission, record: leaderOffer })).toBe(
      true,
    );
    expect(accessOf('admin').can({ permission, record: adminOffer })).toBe(
      true,
    );
  });
});

describe('who may grant which role', () => {
  it.each([
    { accessRole: 'admin', who: ADMIN },
    { accessRole: 'ministry-leader', who: ADMIN },
    { accessRole: 'finance', who: OWNER_ONLY },
    { accessRole: 'owner', who: [] },
    { accessRole: 'volunteer', who: [] },
    { accessRole: 'member', who: [] },
  ])('$accessRole', ({ accessRole, who }) => {
    expect(
      ROLES.filter((role) =>
        accessOf(role).can({
          permission: 'core:access-roles.change',
          record: { churchId, accessRole, ministryId: null, isSelf: false },
        }),
      ),
    ).toEqual(who);
  });

  it.each([
    { accessRole: 'admin', who: [] },
    { accessRole: 'ministry-leader', who: ADMIN },
    { accessRole: 'finance', who: [] },
    { accessRole: 'owner', who: [] },
    { accessRole: 'volunteer', who: [] },
    { accessRole: 'member', who: [] },
  ])('$accessRole to themselves', ({ accessRole, who }) => {
    expect(
      ROLES.filter((role) =>
        accessOf(role).can({
          permission: 'core:access-roles.change',
          record: { churchId, accessRole, ministryId: null, isSelf: true },
        }),
      ),
    ).toEqual(who);
  });
});

describe('who may drop their own role', () => {
  it.each([
    { accessRole: 'admin', droppable: true },
    { accessRole: 'ministry-leader', droppable: true },
    { accessRole: 'finance', droppable: true },
    { accessRole: 'owner', droppable: false },
    { accessRole: 'volunteer', droppable: false },
    { accessRole: 'member', droppable: false },
  ])('$accessRole', ({ accessRole, droppable }) => {
    const dropping = (isSelf: boolean) =>
      ROLES.filter((role) =>
        accessOf(role).can({
          permission: 'core:own-access-roles.change',
          record: { churchId, accessRole, ministryId: null, isSelf },
        }),
      );
    expect(dropping(true)).toEqual(droppable ? MEMBER : []);
    expect(dropping(false)).toEqual([]);
  });
});

describe('an own permission', () => {
  it("never reaches another person's record", () => {
    const permissions = PERMISSIONS.filter(
      (permission) =>
        TABLE[permission].who === VOLUNTEER || TABLE[permission].who === MEMBER,
    );
    const record = {
      churchId,
      userId: otherUserId,
      volunteerId: otherVolunteerId,
    };
    const everything = permissionCatalog.accessFor({
      heldRoles: ROLES.map((role) => ({ role, facts: ana })),
    });

    expect(permissions).toHaveLength(8);
    expect(
      permissions.filter((permission) =>
        everything.can({ permission, record }),
      ),
    ).toEqual([]);
  });
});

describe("a Module's own view of the catalog", () => {
  it('knows its own permissions and no other Module', () => {
    const core: PermissionCatalog<
      CoreAccess['records'],
      HeldRole<CoreAccess['roles']>
    > = permissionCatalog;
    const admin = core.accessFor({
      heldRoles: [{ role: 'admin', facts: ana }],
    });

    expect(
      admin.can({ permission: 'core:calendar.view', record: inChurch }),
    ).toBe(true);
    // @ts-expect-error Core never names a permission of Scheduling
    admin.can({ permission: 'scheduling:schedules.view', record: inMinistry });
  });
});

describe('a check that must not compile', () => {
  const owner = accessOf('owner');
  const decide = (_allowed: boolean) => undefined;

  it('has no record, the name of a type, or a missing field', () => {
    const permission = 'core:invitations.change';

    // @ts-expect-error no record
    expect(owner.can({ permission })).toBe(false);
    // @ts-expect-error the name of a type in place of the record
    expect(owner.can({ permission, record: 'Invitation' })).toBe(false);
    expect(
      accessOf('ministry-leader').can({
        permission,
        // @ts-expect-error the stored level is missing
        record: { churchId, ministryId },
      }),
    ).toBe(false);
  });

  it('names an unknown permission', () => {
    expect(
      // @ts-expect-error "invitation", not "invitations"
      owner.can({ permission: 'core:invitation.change', record: inChurch }),
    ).toBe(false);
  });

  it('reads "manages any Ministry" as a yes', () => {
    const permission = 'core:ministries.view';

    // @ts-expect-error it returns nothing
    decide(owner.requireAnywhere({ permission }));
    // @ts-expect-error it returns nothing
    if (owner.requireAnywhere({ permission })) decide(true);

    expect(owner.requireAnywhere({ permission })).toBeUndefined();
  });
});
