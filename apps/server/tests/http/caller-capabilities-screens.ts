import type {
  HeldAnywhere,
  PermissionRules,
  RulesAccess,
} from '@lunalabs/permissions';
import type { ChurchRecords } from '@/main/di/permission-catalog.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';

/** Over the caller's own records: sent by name, never asked about a record. */
export type OwnPermission =
  | 'core:own-notifications.view'
  | 'core:own-notifications.change'
  | 'core:own-dashboard.view'
  | 'scheduling:own-schedule.view'
  | 'scheduling:own-availability.view'
  | 'scheduling:own-availability.change'
  | 'scheduling:own-swap-requests.change';

type MemberChange = ChurchRecords['core:ministry-members.change'];

/**
 * The permissions held under conditions, and the record the browser asks each
 * about: as the server's, except that an add may name no Ministry yet and leave
 * out the person, whose user id the browser never has.
 */
export type ChurchHeldRecords = Omit<
  ChurchRecords,
  OwnPermission | 'core:ministry-members.change'
> & {
  'core:ministry-members.change': Omit<
    MemberChange,
    'ministryId' | 'subjectUserId'
  > &
    Partial<Pick<MemberChange, 'subjectUserId'>> & {
      ministryId: MemberChange['ministryId'] | null;
    };
};

export type CallerAccess = RulesAccess<ChurchHeldRecords, OwnPermission>;

export interface LedMinistry {
  ministryId: string;
  name: string;
}

/** `getCallerCapabilities`' answer: the three old fields beside the rules. */
export interface CallerAnswer {
  churchId: string;
  isChurchAdmin: boolean;
  ledMinistries: LedMinistry[];
  hasVolunteerMembership: boolean;
  rules: PermissionRules;
}

/** One place of a screen: what it reads today, and what it asks the rules. */
export interface ScreenQuestion {
  name: string;
  old: (answer: CallerAnswer) => boolean;
  asks: (access: CallerAccess) => HeldAnywhere | boolean;
}

/** A record's id, and the label a question names it by, the same on every run. */
export interface Labelled {
  id: string;
  label: string;
}

export interface ScreenQuestionsInput {
  churchId: string;
  /** Every Ministry of every Church: a form may name any. */
  ministries: readonly Labelled[];
  /** Whom a dialog adds: the caller and somebody else. */
  subjects: readonly Labelled[];
}

const isChurchAdmin = ({ isChurchAdmin: admin }: CallerAnswer) => admin;
const isAdminOrLeader = (answer: CallerAnswer) =>
  answer.isChurchAdmin || answer.ledMinistries.length > 0;
const serves = ({ hasVolunteerMembership }: CallerAnswer) =>
  hasVolunteerMembership;

/** Held anywhere: for a menu, a page or a Home section, never for one record. */
function anywhere(
  name: string,
  permission: keyof ChurchHeldRecords | OwnPermission,
  old: (answer: CallerAnswer) => boolean,
): ScreenQuestion {
  return {
    name,
    old,
    asks: (access) => access.heldAnywhere({ permission }),
  };
}

/** The spec's screens table, #1727's places included. */
export function screenQuestions(input: ScreenQuestionsInput): ScreenQuestion[] {
  const churchId = ChurchId.from(input.churchId);
  const ministries = input.ministries.map(({ id, label }) => ({
    ministryId: MinistryId.from(id),
    label,
  }));
  const subjects = input.subjects.map(({ id, label }) => ({
    subjectUserId: UserId.from(id),
    label,
  }));
  const everyMinistry = [
    { ministryId: null, label: 'no Ministry yet' },
    ...ministries,
  ];
  const offers = everyMinistry.map(
    ({ ministryId, label }): ScreenQuestion => ({
      name: `invite as leader in ${label}`,
      old: isChurchAdmin,
      asks: (access) =>
        access.can({
          permission: 'core:invitations.change',
          record: { churchId, ministryId, ministryAccessLevel: 'leader' },
        }),
    }),
  );
  const leaderAdds = ministries.flatMap(({ ministryId, label: ministry }) =>
    subjects.map(
      ({ subjectUserId, label: subject }): ScreenQuestion => ({
        name: `add ${subject} as leader in ${ministry}`,
        old: isChurchAdmin,
        asks: (access) =>
          access.can({
            permission: 'core:ministry-members.change',
            record: {
              churchId,
              ministryId,
              subjectUserId,
              ministryAccessLevel: 'leader',
              operation: 'add',
            },
          }),
      }),
    ),
  );
  // As the two add dialogs ask: nobody picked, the Ministry chosen or not yet.
  const unpickedLeaderAdds = everyMinistry.map(
    ({ ministryId, label }): ScreenQuestion => ({
      name: `add somebody as leader in ${label}`,
      old: isChurchAdmin,
      asks: (access) =>
        access.can({
          permission: 'core:ministry-members.change',
          record: {
            churchId,
            ministryId,
            ministryAccessLevel: 'leader',
            operation: 'add',
          },
        }),
    }),
  );
  const forTheChurch = (
    name: string,
    permission:
      | 'core:ministries.change'
      | 'core:calendar.change'
      | 'core:event-templates.change'
      | 'core:event-templates.view',
  ): ScreenQuestion => ({
    name,
    old: isChurchAdmin,
    asks: (access) => access.can({ permission, record: { churchId } }),
  });
  return [
    anywhere(
      'Church identity: menu, page',
      'core:church-settings.view',
      isChurchAdmin,
    ),
    anywhere(
      'Ministries: menu, pages',
      'core:ministries.view',
      isAdminOrLeader,
    ),
    anywhere('People: menu, pages', 'core:people.view', isAdminOrLeader),
    anywhere('Invitations: pages', 'core:invitations.view', isAdminOrLeader),
    anywhere(
      'Event templates: menu',
      'core:event-templates.view',
      isChurchAdmin,
    ),
    anywhere('Cycles: menu', 'core:calendar.view', isChurchAdmin),
    anywhere(
      'Schedules: menu, search palette, Home leadership',
      'scheduling:schedules.view',
      isAdminOrLeader,
    ),
    anywhere(
      'My schedule: menu, pages',
      'scheduling:own-schedule.view',
      serves,
    ),
    anywhere(
      'My availability: menu, pages',
      'scheduling:own-availability.view',
      serves,
    ),
    anywhere('Home serving', 'core:own-dashboard.view', serves),
    anywhere('Home Church section', 'core:church-settings.view', isChurchAdmin),
    anywhere('Home Cycles band', 'core:calendar.view', isChurchAdmin),
    forTheChurch(
      'Ministry Settings, create Ministry',
      'core:ministries.change',
    ),
    forTheChurch('Public fields in an Event', 'core:calendar.change'),
    forTheChurch('Public fields in a template', 'core:event-templates.change'),
    forTheChurch('Usual setup link to templates', 'core:event-templates.view'),
    {
      name: 'invite as admin',
      old: isChurchAdmin,
      asks: (access) =>
        access.can({
          permission: 'core:invitations.change',
          record: { churchId, ministryId: null, ministryAccessLevel: null },
        }),
    },
    ...offers,
    ...leaderAdds,
    ...unpickedLeaderAdds,
    {
      name: 'People: "Sem ministério" and the Ministry filter',
      old: isChurchAdmin,
      asks: (access) =>
        access.can({
          permission: 'core:people.view',
          record: { churchId, ministryId: null },
        }),
    },
    {
      name: 'Schedules Ministry filter, Home "whole Church" hint',
      old: isChurchAdmin,
      asks: (access) =>
        access.can({
          permission: 'scheduling:schedules.view',
          record: { churchId, ministryId: null },
        }),
    },
  ];
}
