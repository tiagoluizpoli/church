import { describe, expect, it } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import type { ChurchRecords } from '@/main/di/permission-catalog.types';
import { AuthorityService } from '@/modules/core/domain/authority/authority-service';
import type {
  AuthorityActor,
  AuthorityDecision,
  AuthorityResource,
  ChurchMembershipFact,
  MinistryMembershipFact,
  PermissionScope,
} from '@/modules/core/domain/authority/types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type {
  CorePermission,
  CorePermissionQuestion,
} from '@/modules/core/domain/permissions/core-access';
import type { PermissionQuestion } from '@/modules/core/domain/permissions/permission-question';

/**
 * The rules Volunteer Scheduling still asks and the catalog, asked the same
 * questions about every kind of caller: same answer, same refusal reason. It
 * goes with the last old rule (#1712).
 */
const home = ChurchId.from('home');
const away = ChurchId.from('away');
const [worship, kids, media] = ['worship', 'kids', 'media'].map(
  MinistryId.from,
) as [MinistryId, MinistryId, MinistryId];
const ana = UserId.from('ana');
const anaVolunteer = VolunteerId.from('ana-volunteer');
const biaVolunteer = VolunteerId.from('bia-volunteer');

const CHURCHES = [home, away];
const MINISTRIES = [worship, kids, media];
const LEVELS = ['leader', 'volunteer'] as const;

const churchMemberships: (ChurchMembershipFact | null)[] = [
  null,
  { churchId: home, accessLevel: 'member' },
  { churchId: home, accessLevel: 'admin' },
  { churchId: away, accessLevel: 'member' },
  { churchId: away, accessLevel: 'admin' },
];

const at = (
  ministryId: MinistryId,
  accessLevel: 'leader' | 'volunteer',
  churchId = home,
): MinistryMembershipFact => ({
  churchId,
  ministryId,
  ministryName: ministryId,
  accessLevel,
  qualifiedRoleIds: [],
});

/** None, or any mix of levels in two Ministries; the third is never theirs. */
const ministryMemberships: MinistryMembershipFact[][] = [
  [],
  ...LEVELS.flatMap((level) => [[at(worship, level)], [at(kids, level)]]),
  ...LEVELS.flatMap((first) =>
    LEVELS.map((second) => [at(worship, first), at(kids, second)]),
  ),
];

const actorOf = (facts: Partial<AuthorityActor>): AuthorityActor => ({
  userId: ana,
  volunteerId: anaVolunteer,
  activeChurchId: home,
  churchMembership: { churchId: home, accessLevel: 'member' },
  ministryMemberships: [],
  ...facts,
});

const ACTORS: AuthorityActor[] = churchMemberships.flatMap(
  (churchMembership) => [
    // A person with no Volunteer profile has no Ministry Membership.
    actorOf({ churchMembership, volunteerId: null }),
    ...ministryMemberships.map((memberships) =>
      actorOf({ churchMembership, ministryMemberships: memberships }),
    ),
  ],
);

interface Compared {
  actor: AuthorityActor;
  asked: string;
  before: AuthorityDecision;
  after: AuthorityDecision;
}

interface CompareInput {
  actor: AuthorityActor;
  action: 'manage' | 'participate';
  resource: AuthorityResource;
  question: PermissionQuestion<ChurchRecords>;
  oldScope?: 'function' | 'object';
  scope?: PermissionScope;
}

const compare = ({
  actor,
  action,
  resource,
  question,
  oldScope,
  scope = oldScope,
}: CompareInput): Compared => ({
  actor,
  asked: JSON.stringify({ question, scope }),
  before: AuthorityService.authorize({
    actor,
    action,
    resource,
    scope: oldScope,
  }),
  after: AuthorityService.decide({
    catalog: permissionCatalog,
    actor,
    question,
    scope,
  }),
});

const SCOPES = ['function', 'object'] as const;

/** The operations only an admin may do. */
const churchQuestions = (churchId: ChurchId): CorePermissionQuestion[] => [
  ...(
    [
      'core:church-settings.view',
      'core:church-settings.change',
      'core:calendar.view',
      'core:calendar.change',
      'core:event-templates.view',
      'core:event-templates.change',
      'core:ministries.change',
    ] as const
  ).map((permission) => ({ permission, record: { churchId } })),
  ...(
    [
      'core:ministries.view',
      'core:people.view',
      'core:invitations.view',
    ] as const
  ).map((permission) => ({
    permission,
    record: { churchId, ministryId: null },
  })),
  ...['admin', 'ministry-leader'].map((accessRole) => ({
    permission: 'core:access-roles.change' as const,
    record: { churchId, accessRole, ministryId: null },
  })),
  {
    permission: 'core:invitations.change',
    record: { churchId, ministryId: null, ministryAccessLevel: null },
  },
];

const MINISTRY_PERMISSIONS = [
  'core:ministries.view',
  'core:ministry-structure.view',
  'core:ministry-structure.change',
  'core:ministry-members.view',
  'core:people.view',
  'core:invitations.view',
] as const;

const recordsOf = (actor: AuthorityActor): Compared[] =>
  CHURCHES.flatMap((churchId) => [
    ...SCOPES.flatMap((oldScope) => [
      ...churchQuestions(churchId).map((question) =>
        compare({
          actor,
          action: 'manage',
          resource: { type: 'church', churchId },
          question,
          oldScope,
        }),
      ),
      ...[anaVolunteer, biaVolunteer].map((volunteerId) =>
        compare({
          actor,
          action: 'participate',
          resource: { type: 'church', churchId, ownerVolunteerId: volunteerId },
          question: {
            permission: 'core:own-dashboard.view',
            record: { churchId, volunteerId },
          },
          oldScope,
        }),
      ),
      ...MINISTRIES.flatMap((ministryId) =>
        MINISTRY_PERMISSIONS.map((permission) =>
          compare({
            actor,
            action: 'manage',
            resource: { type: 'ministry', churchId, ministryId },
            question: { permission, record: { churchId, ministryId } },
            oldScope,
          }),
        ),
      ),
    ]),
  ]);

/** Who could do it to any record at all: the question behind every 403. */
const anywhere = (actor: AuthorityActor): Compared[] => {
  const church: AuthorityResource = { type: 'church', churchId: home };
  const manage = (resource: AuthorityResource) =>
    AuthorityService.authorize({ actor, action: 'manage', resource });
  const manageChurch = manage(church);
  const managesOne = MINISTRIES.map((ministryId) =>
    manage({ type: 'ministry', churchId: home, ministryId }),
  ).find(({ allowed }) => allowed);
  const serves = AuthorityService.authorize({
    actor,
    action: 'participate',
    resource: church,
  });
  const before: Partial<Record<CorePermission, AuthorityDecision>> = {
    'core:church-settings.view': manageChurch,
    'core:church-settings.change': manageChurch,
    'core:calendar.view': manageChurch,
    'core:calendar.change': manageChurch,
    'core:event-templates.view': manageChurch,
    'core:event-templates.change': manageChurch,
    'core:ministries.view': managesOne ?? manageChurch,
    'core:ministries.change': manageChurch,
    'core:ministry-structure.view': managesOne ?? manageChurch,
    'core:ministry-structure.change': managesOne ?? manageChurch,
    'core:ministry-members.view': managesOne ?? manageChurch,
    'core:ministry-members.change': managesOne ?? manageChurch,
    'core:people.view': managesOne ?? manageChurch,
    'core:access-roles.change': manageChurch,
    'core:invitations.view': managesOne ?? manageChurch,
    'core:invitations.change': managesOne ?? manageChurch,
    'core:own-dashboard.view': serves,
  };
  return Object.entries(before).map(([name, decision]) => {
    const permission = name as CorePermission;
    return {
      actor,
      asked: `${permission} anywhere`,
      before: decision,
      after: AuthorityService.decideAnywhere({
        catalog: permissionCatalog,
        actor,
        permission,
      }),
    };
  });
};

const LEADER_PERMISSIONS = [
  'scheduling:schedules.view',
  'scheduling:schedules.change',
  'scheduling:availability.view',
  'scheduling:availability.change',
  'scheduling:usual-setup.view',
  'scheduling:usual-setup.change',
  'scheduling:swap-requests.view',
  'scheduling:swap-requests.change',
] as const;
const OWN_PERMISSIONS = [
  'scheduling:own-schedule.view',
  'scheduling:own-availability.view',
  'scheduling:own-availability.change',
  'scheduling:own-swap-requests.change',
] as const;

/** Every record Scheduling asks about, each refusal told as a 403 and as a 404. */
const schedulingRecords = (actor: AuthorityActor): Compared[] =>
  CHURCHES.flatMap((churchId) =>
    SCOPES.flatMap((oldScope) => [
      ...MINISTRIES.flatMap((ministryId) => [
        ...LEADER_PERMISSIONS.map((permission) =>
          compare({
            actor,
            action: 'manage',
            resource: { type: 'ministry', churchId, ministryId },
            question: { permission, record: { churchId, ministryId } },
            oldScope,
          }),
        ),
        compare({
          actor,
          action: 'manage',
          resource: { type: 'church', churchId },
          question: {
            permission: 'scheduling:ministry-settings.change',
            record: { churchId, ministryId },
          },
          oldScope,
        }),
      ]),
      compare({
        actor,
        action: 'manage',
        resource: { type: 'church', churchId },
        question: {
          permission: 'scheduling:schedules.view',
          record: { churchId, ministryId: null },
        },
        oldScope,
      }),
      ...[anaVolunteer, biaVolunteer].flatMap((volunteerId) =>
        OWN_PERMISSIONS.map((permission) =>
          compare({
            actor,
            action: 'participate',
            resource: {
              type: 'church',
              churchId,
              ownerVolunteerId: volunteerId,
            },
            question: { permission, record: { churchId, volunteerId } },
            oldScope,
          }),
        ),
      ),
    ]),
  );

const schedulingAnywhere = (actor: AuthorityActor): Compared[] => {
  const church: AuthorityResource = { type: 'church', churchId: home };
  const ask = (action: 'manage' | 'participate', resource = church) =>
    AuthorityService.authorize({ actor, action, resource });
  const managesOne =
    MINISTRIES.map((ministryId) =>
      ask('manage', { type: 'ministry', churchId: home, ministryId } as never),
    ).find(({ allowed }) => allowed) ?? ask('manage');
  const before = [
    ...LEADER_PERMISSIONS.map((name) => [name, managesOne] as const),
    ['scheduling:ministry-settings.change', ask('manage')] as const,
    // What `requireVolunteer` asked: does the caller serve at all?
    ...OWN_PERMISSIONS.map((name) => [name, ask('participate')] as const),
  ];
  return before.map(([permission, decision]) => ({
    actor,
    asked: `${permission} anywhere`,
    before: decision,
    after: AuthorityService.decideAnywhere({
      catalog: permissionCatalog,
      actor,
      permission,
    }),
  }));
};

describe('the catalog answers as the old rules do', () => {
  it('about every kind of caller and record, reasons included', () => {
    const compared = ACTORS.flatMap((actor) => [
      ...recordsOf(actor),
      ...anywhere(actor),
    ]);
    const different = compared.filter(
      ({ before, after }) => JSON.stringify(before) !== JSON.stringify(after),
    );
    expect(different).toEqual([]);
    const allowed = compared.filter(({ before }) => before.allowed).length;
    // Counted, so a question that stops being asked is noticed.
    expect({ asked: compared.length, allowed }).toEqual({
      asked: 7_450,
      allowed: 940,
    });
  });

  it('about everything Scheduling asks, own records and reasons included', () => {
    const compared = ACTORS.flatMap((actor) => [
      ...schedulingRecords(actor),
      ...schedulingAnywhere(actor),
    ]);
    const different = compared.filter(
      ({ before, after }) => JSON.stringify(before) !== JSON.stringify(after),
    );
    expect(different).toEqual([]);
    const allowed = compared.filter(({ before }) => before.allowed).length;
    expect({ asked: compared.length, allowed }).toEqual({
      asked: 7_850,
      allowed: 978,
    });
  });

  it('about what a list shows each kind of caller', () => {
    const reachBefore = (actor: AuthorityActor) => {
      const manages = (resource: AuthorityResource) =>
        AuthorityService.authorize({ actor, action: 'manage', resource })
          .allowed;
      if (manages({ type: 'church', churchId: home })) {
        return { kind: 'church' };
      }
      const ministryIds = MINISTRIES.filter((ministryId) =>
        manages({ type: 'ministry', churchId: home, ministryId }),
      );
      return ministryIds.length > 0
        ? { kind: 'ministries', ministryIds }
        : null;
    };
    for (const actor of ACTORS) {
      for (const permission of [
        'core:ministries.view',
        'core:people.view',
        'core:invitations.view',
        'scheduling:schedules.view',
      ] as const) {
        expect(
          AuthorityService.resolveReach({
            catalog: permissionCatalog,
            actor,
            permission,
          }),
        ).toEqual(reachBefore(actor));
      }
    }
  });
});
