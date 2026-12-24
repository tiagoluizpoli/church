import {
  accessGrant,
  assignmentProposalApplication,
  availabilityAsk,
  billedMonth,
  billLine,
  churchModule,
  eventGroup,
  eventGroupTemplate,
  identityAudit,
  memberCount,
  ministry,
  ministryParticipation,
  ministrySchedulingSettings,
  notification,
  outboxMessage,
  scheduleLastTold,
  swapRequest,
  user,
  volunteerTransfer,
} from '@church/db';
import {
  type Instant,
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  toDate,
} from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { notificationKindDataSchemas } from '@/main/di/notification-kinds';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { deriveSeedId } from '@/seeds/builders/derived-id';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildMinistryInvitation,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import { buildEventTemplate, buildUsualSetup } from '@/seeds/builders/planning';
import {
  buildAssignment,
  buildAssignmentAudit,
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { insertDueBill } from '@/tests/test-support/overdue-bills';

/**
 * The Church of #1820's test 3, row by row as part B of the step-1 table
 * (comment on #1820) names them: every Scheduling table filled, an Open, a
 * Past and a Draft Cycle, Events ended, running and to come. The run that
 * deletes it is at `DELETION_AT`; Scheduling went off on 01/03/2027 and both
 * warnings counted, so the rule says "delete" from Thu 02/03/2028.
 */

/** T: the run's instant. E2 ends exactly then. */
export const DELETION_AT = parseInstant({ value: '2028-03-02T13:00:00.000Z' });
export const OFF_SINCE = parseInstant({ value: '2027-03-01T12:00:00.000Z' });
/** The warnings' stored times: midnight in São Paulo on their days. */
export const FIRST_WARNED_AT = parseInstant({
  value: '2028-01-31T03:00:00.000Z',
});
export const LAST_WARNED_AT = parseInstant({
  value: '2028-02-24T03:00:00.000Z',
});
/** U-v1's user: a member of both filled Churches (part C). */
export const SHARED_VOLUNTEER_USER = 'ret-v1';

const instant = (value: string) => parseInstant({ value });
const date = (value: string) => toDate({ instant: instant(value) });

/** The Events of part B.1: Cycle, status, start and end. */
const EVENTS = [
  ['E1', 'K1', 'scheduled', '2028-02-27T12:00:00Z', '2028-02-27T14:00:00Z'],
  ['E2', 'K1', 'scheduled', '2028-03-02T11:00:00Z', '2028-03-02T13:00:00Z'],
  ['E3', 'K1', 'scheduled', '2028-03-02T12:00:00Z', '2028-03-02T14:00:00Z'],
  ['E4', 'K1', 'scheduled', '2028-03-05T12:00:00Z', '2028-03-05T14:00:00Z'],
  ['E5', 'K1', 'cancelled', '2028-02-20T12:00:00Z', '2028-02-20T14:00:00Z'],
  ['E6', 'K1', 'cancelled', '2028-03-09T12:00:00Z', '2028-03-09T14:00:00Z'],
  ['E7', 'K2', 'past', '2028-01-09T12:00:00Z', '2028-01-09T14:00:00Z'],
  ['E8', 'K3', 'draft', '2028-04-02T12:00:00Z', '2028-04-02T14:00:00Z'],
  ['E9', 'K4', 'scheduled', '2028-06-04T12:00:00Z', '2028-06-04T14:00:00Z'],
] as const;

type ParticipationRow = readonly [
  code: string,
  ministry: string,
  event: string,
  state: 'preparing' | 'availability_requested' | 'assigning' | 'published',
  touched: boolean,
  /** The blocks it serves: its `actually_serves` rows. */
  serves: readonly string[],
];

/** Part B.2's participations; the Shift of each is `S` and the same number. */
const PARTICIPATIONS: readonly ParticipationRow[] = [
  ['P1', 'M1', 'E1', 'published', true, []],
  ['P2', 'M1', 'E2', 'published', true, []],
  ['P3', 'M1', 'E3', 'assigning', true, ['B3']],
  ['P4', 'M1', 'E4', 'availability_requested', true, ['B4']],
  ['P5', 'M1', 'E5', 'published', true, []],
  ['P6', 'M1', 'E6', 'preparing', true, []],
  ['P7', 'M1', 'E7', 'published', true, []],
  ['P8', 'M1', 'E8', 'preparing', true, []],
  ['P9', 'M2', 'E4', 'preparing', false, ['B4']],
  ['P10', 'M3', 'E8', 'availability_requested', true, []],
  ['P11', 'M1', 'E9', 'published', true, ['B9']],
];

/** Shift and requirement: S7's is SR7 (the coordinator's answer of 2026-12-23). */
const REQUIREMENTS = [
  ['SR1', 'S1', 2],
  ['SR3', 'S3', 1],
  ['SR4', 'S4', 1],
  ['SR7', 'S7', 1],
  ['SR8', 'S8', 1],
  ['SR11', 'S11', 1],
] as const;

const ASSIGNMENTS = [
  ['A1', 'S1', 'SR1', 'V1', 'pending'],
  ['A2', 'S3', 'SR3', 'V2', 'pending'],
  ['A3', 'S3', 'SR3', 'V1', 'cancelled'],
  ['A4', 'S4', 'SR4', 'V1', 'draft'],
  ['A5', 'S7', 'SR7', 'V3', 'pending'],
  ['A6', 'S11', 'SR11', 'V2', 'pending'],
] as const;

type OutboxRow = readonly [
  code: string,
  kind: 'notification' | 'invitation.chained' | 'billing.transactional',
  notice: string | null,
  status: 'pending' | 'sent' | 'failed',
  user: string,
];

const OUTBOX: readonly OutboxRow[] = [
  ['O1', 'notification', 'schedule_published', 'sent', 'v1'],
  ['O2', 'notification', 'availability_opened', 'sent', 'v2'],
  ['O3', 'notification', 'swap_request', 'sent', 'ldr'],
  ['O4', 'notification', 'availability_reminder', 'pending', 'v1'],
  ['O5', 'notification', 'event_changed', 'failed', 'v2'],
  ['O6', 'notification', 'ministry_added', 'sent', 'v1'],
  ['O7', 'notification', 'module_data_deletion_soon', 'sent', 'own'],
  ['O8', 'notification', 'module_data_deletion_week', 'sent', 'fin'],
  ['O9', 'invitation.chained', null, 'sent', 'v2'],
  ['O10', 'billing.transactional', null, 'pending', 'fin'],
];

/** Notification, its kind, whether read, and its outbox row's code. */
const NOTIFICATIONS = [
  ['N1', 'schedule_published', true, 'O1'],
  ['N2', 'availability_opened', false, 'O2'],
  ['N3', 'swap_request', false, 'O3'],
  ['N4', 'ministry_added', true, 'O6'],
  ['N5', 'module_data_deletion_soon', true, 'O7'],
  ['N6', 'module_data_deletion_week', false, 'O8'],
  ['N7', 'ministry_invitation', true, 'O9'],
] as const;

const USER_KEYS = ['own', 'fin', 'ldr', 'v2', 'v3'] as const;

export interface PlantFilledChurchInput {
  churchId: string;
  slug: string;
  /** Off since 01/03/2027 with both warnings counted (C1), or on (C2). */
  isOff: boolean;
  /** The Church V3 moved to: VT1 is written there (part B.1). */
  transferTo?: FilledChurch;
  /**
   * C1: the shared user's Volunteer profile V1 is active here. One active
   * profile per person across Churches, so in every other Church it is
   * Retired, with the same rows (Kit, 2026-12-23).
   */
  holdsSharedProfile?: boolean;
}

export interface FilledChurch {
  churchId: string;
  /** A row's id from its part B code, e.g. `id('P3')`. */
  id(code: string): string;
  /** A user's id from its part B key, e.g. `user('own')`; `v1` is shared. */
  user(key: string): string;
  /** The names, emails and ids of the Church's own people (not the shared one), for test 3's search. */
  markers: Map<string, string>;
  /** A planted row's part B code from its id, e.g. `codeOf(id('P3'))` is `P3`. */
  codeOf(rowId: string): string | undefined;
}

/** Plants part B's Church. Ids are derived from the Church and the code. */
export async function plantFilledChurch({
  churchId,
  slug,
  isOff,
  transferTo,
  holdsSharedProfile = false,
}: PlantFilledChurchInput): Promise<FilledChurch> {
  const codes = new Map<string, string>();
  const id = (code: string) => {
    const rowId = deriveSeedId({
      kind: 'retention-filled',
      parentIds: [churchId, code],
    });
    codes.set(rowId, code);
    return rowId;
  };
  const userOf = (key: string) =>
    key === 'v1' ? SHARED_VOLUNTEER_USER : `ret-${slug}-${key}`;
  const markers = new Map<string, string>();
  const inChurch = { db, churchId };

  await buildChurch({
    db,
    id: churchId,
    name: slug,
    slug,
    timezone: 'America/Sao_Paulo',
  });
  const shared = SHARED_VOLUNTEER_USER;
  const [isShared] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, shared));
  // The shared volunteer is built with the first Church planted.
  if (!isShared) {
    await buildUser({
      db,
      id: shared,
      name: 'Valéria Partilhada',
      email: `${shared}@retention.test`,
    });
  }
  for (const key of ['v1', ...USER_KEYS]) {
    const userId = userOf(key);
    if (key !== 'v1') {
      const name = `Pessoa ${slug} ${key}`;
      await buildUser({
        db,
        id: userId,
        name,
        email: `${userId}@retention.test`,
      });
      markers.set(name, `${key}'s name`);
      markers.set(`${userId}@retention.test`, `${key}'s email`);
      // Not the shared user: her rows in the other Church stay, by design.
      markers.set(userId, `${key}'s user id`);
    }
    await buildChurchMembership({
      db,
      id: id(`CM-${key}`),
      churchId,
      userId,
      accessLevel: 'member',
    });
  }
  for (const [key, role] of [
    ['own', 'owner'],
    ['fin', 'finance'],
    ['ldr', 'admin'],
  ] as const) {
    await db
      .insert(accessGrant)
      .values({ churchId, userId: userOf(key), role });
  }

  // Volunteers, Ministries, Roles, Sectors, Memberships.
  for (const [code, key] of [
    ['V1', 'v1'],
    ['V2', 'v2'],
    ['V3', 'v3'],
  ] as const) {
    await buildVolunteer({
      ...inChurch,
      id: id(code),
      userId: userOf(key),
      leftAt:
        code === 'V3' || (code === 'V1' && !holdsSharedProfile)
          ? instant('2027-12-01T12:00:00Z')
          : undefined,
    });
    markers.set(id(code), `${code}'s id`);
  }
  for (const code of ['M1', 'M2', 'M3', 'M4']) {
    await buildMinistry({
      ...inChurch,
      id: id(code),
      name: `${slug} ${code}`,
      defaultDirection: code === 'M1' ? 'all_in' : undefined,
      schedulingStopRequestedAt:
        code === 'M2' ? date('2027-02-10T12:00:00Z') : undefined,
    });
  }
  await db
    .update(ministrySchedulingSettings)
    .set({
      eventGroupCatchAllName: 'Outros',
      prepMinutes: 15,
      wrapUpMinutes: 10,
    })
    .where(eq(ministrySchedulingSettings.ministryId, id('M1')));
  await db
    .update(ministrySchedulingSettings)
    .set({ prepMinutes: 5 })
    .where(eq(ministrySchedulingSettings.ministryId, id('M3')));
  await db
    .update(ministry)
    .set({ deletedAt: date('2027-06-01T12:00:00Z') })
    .where(eq(ministry.id, id('M3')));
  // M4 has no part.
  await db
    .delete(ministrySchedulingSettings)
    .where(eq(ministrySchedulingSettings.ministryId, id('M4')));
  const inM1 = { ...inChurch, ministryId: id('M1') };
  await buildRole({ ...inM1, id: id('R1'), name: 'Recepção' });
  await buildSector({ ...inM1, id: id('X1'), name: 'Entrada' });
  for (const [code, volunteer, isEnded] of [
    ['MM1', 'V1', false],
    ['MM2', 'V2', false],
    ['MM3', 'V3', true],
  ] as const) {
    await buildMinistryMembership({
      ...inM1,
      id: id(code),
      volunteerId: id(volunteer),
      ministryAccessLevel: 'volunteer',
      roleIds: [id('R1')],
      ...(isEnded && {
        status: 'inactive' as const,
        leftAt: instant('2027-12-01T12:00:00Z'),
      }),
    });
    markers.set(id(code), `${code}'s id`);
  }

  // The calendar: a template with one block, three Cycles, nine Events.
  await buildEventTemplate({
    ...inChurch,
    id: id('ET1'),
    name: 'Culto',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [
      {
        id: id('TB1'),
        label: 'Culto',
        startTime: parseTimeOfDay({ value: '09:00' }),
        endTime: parseTimeOfDay({ value: '11:00' }),
      },
    ],
  });
  for (const [code, state, start, end] of [
    ['K1', 'open', '2028-02-01', '2028-03-31'],
    ['K2', 'past-from-open', '2028-01-01', '2028-01-31'],
    ['K3', 'draft', '2028-04-01', '2028-04-30'],
    // E9's Past Cycle: May stays free for the Drafts the tests make.
    ['K4', 'past-from-open', '2028-06-01', '2028-06-30'],
  ] as const) {
    await buildCycle({
      ...inChurch,
      id: id(code),
      name: `${slug} ${code}`,
      startDate: parseCalendarDay({ value: start }),
      endDate: parseCalendarDay({ value: end }),
      state,
    });
  }
  const blockTimes = new Map<string, { start: Instant; end: Instant }>();
  for (const [code, cycle, status, start, end] of EVENTS) {
    const times = { start: instant(start), end: instant(end) };
    await buildEvent({
      ...inChurch,
      id: id(code),
      cycleId: id(cycle),
      title: `${slug} ${code}`,
      status,
      ...times,
    });
    const block = `B${code.slice(1)}`;
    await buildEventTimeBlock({
      ...inChurch,
      id: id(block),
      eventId: id(code),
      // Opening a Draft refuses a block with no label.
      label: 'Culto',
      ...times,
    });
    blockTimes.set(block, times);
  }

  // Scheduling's 15 tables.
  for (const [
    code,
    ministryCode,
    eventCode,
    state,
    touched,
    serves,
  ] of PARTICIPATIONS) {
    await buildMinistryParticipation({
      ...inChurch,
      id: id(code),
      ministryId: id(ministryCode),
      eventId: id(eventCode),
      state,
      eventTimeBlockIds: serves.map(id),
    });
    if (touched) {
      await db
        .update(ministryParticipation)
        .set({ touchedAt: date('2028-02-15T12:00:00Z') })
        .where(eq(ministryParticipation.id, id(code)));
    }
    const shift = `S${code.slice(1)}`;
    const block = `B${eventCode.slice(1)}`;
    const times = blockTimes.get(block);
    if (!times) throw new Error(`No block ${block}`);
    await buildShift({
      ...inChurch,
      id: id(shift),
      participationId: id(code),
      eventTimeBlockId: id(block),
      ...times,
    });
  }
  const participationOf = (shift: string) => id(`P${shift.slice(1)}`);
  for (const [code, shift, peopleNeeded] of REQUIREMENTS) {
    await buildShiftRequirement({
      ...inChurch,
      id: id(code),
      participationId: participationOf(shift),
      shiftId: id(shift),
      roleId: id('R1'),
      sectorId: id('X1'),
      peopleNeeded,
    });
  }
  for (const [code, shift, requirement, volunteer, status] of ASSIGNMENTS) {
    await buildAssignment({
      ...inChurch,
      id: id(code),
      participationId: participationOf(shift),
      shiftId: id(shift),
      shiftRequirementId: id(requirement),
      volunteerId: id(volunteer),
      roleId: id('R1'),
      status,
      assignedBy: userOf('ldr'),
    });
  }
  await buildAssignmentAudit({
    ...inChurch,
    id: id('AA1'),
    assignmentId: id('A1'),
    actorId: userOf('ldr'),
    action: 'created',
    occurredAt: instant('2028-02-10T12:00:00Z'),
  });
  await buildAssignmentAudit({
    ...inChurch,
    id: id('AA2'),
    assignmentId: id('A3'),
    actorId: userOf('ldr'),
    action: 'deleted',
    occurredAt: instant('2028-02-11T12:00:00Z'),
  });
  await db.insert(assignmentProposalApplication).values({
    churchId,
    applicationKey: id('APA1'),
    cycleId: id('K1'),
    ministryId: id('M1'),
    reviewToken: 'review',
    additions: [
      { volunteerId: id('V1'), shiftId: id('S3') },
      { volunteerId: id('V2'), shiftId: id('S3') },
    ],
    appliedBy: userOf('ldr'),
    appliedAt: date('2028-02-10T12:00:00Z'),
  });
  await db.insert(scheduleLastTold).values({
    churchId,
    ministryId: id('M1'),
    cycleId: id('K1'),
    volunteerId: id('V1'),
    assignments: [{ assignmentId: id('A1') }],
  });
  for (const [code, ministryCode, cycle] of [
    ['Q1', 'M1', 'K1'],
    ['Q3', 'M3', 'K3'],
  ] as const) {
    await db.insert(availabilityAsk).values({
      id: id(code),
      churchId,
      ministryId: id(ministryCode),
      cycleId: id(cycle),
      askedAt: date('2028-02-05T12:00:00Z'),
    });
  }
  for (const [code, membership, state] of [
    ['AC1', 'MM1', 'confirmed'],
    ['AC2', 'MM2', 'pending'],
  ] as const) {
    await buildAvailabilityCheck({
      ...inChurch,
      id: id(code),
      cycleId: id('K1'),
      ministryMembershipId: id(membership),
      state,
    });
  }
  await buildUnavailableShift({
    ...inChurch,
    id: id('UN1'),
    availabilityCheckId: id('AC1'),
    shiftId: id('S4'),
  });
  await db.insert(swapRequest).values([
    {
      id: id('SW1'),
      churchId,
      assignmentId: id('A2'),
      status: 'open',
      note: `Pessoa ${slug} v2 viaja`,
      raisedBy: userOf('v2'),
      shiftId: id('S3'),
    },
    {
      // Part B's "closed": the check allows covered among the closed states.
      id: id('SW2'),
      churchId,
      assignmentId: id('A1'),
      status: 'covered',
      raisedBy: userOf('v1'),
      closedBy: userOf('ldr'),
      closedAt: date('2028-02-12T12:00:00Z'),
      replacementAssignmentId: id('A3'),
    },
  ]);
  await buildUsualSetup({
    ...inM1,
    id: id('US1'),
    sourceTemplateTimeBlockId: id('TB1'),
    serves: true,
    shiftSplit: { kind: 'equal', count: 1 },
    headcounts: [
      { shiftIndex: 0, sectorId: id('X1'), roleId: id('R1'), peopleNeeded: 2 },
    ],
  });
  await db.insert(eventGroup).values({
    id: id('G1'),
    churchId,
    ministryId: id('M1'),
    name: 'Manhã',
    position: 0,
  });
  await db.insert(eventGroupTemplate).values({
    id: id('GT1'),
    churchId,
    ministryId: id('M1'),
    groupId: id('G1'),
    eventTemplateId: id('ET1'),
    position: 0,
  });

  // Notifications and their outbox rows.
  for (const [code, kind, notice, status, key] of OUTBOX) {
    const to = { userId: userOf(key), churchId };
    await db.insert(outboxMessage).values({
      id: id(code),
      churchId,
      kind,
      status,
      payload:
        kind === 'notification'
          ? { kind: notice, to, data: { cycleId: id('K1') } }
          : { to },
      scheduledFor: date('2028-02-20T12:00:00Z'),
      correlationId: id(`corr-${code}`),
      ...(status === 'sent' && { sentAt: date('2028-02-20T12:00:01Z') }),
      ...(status === 'failed' && {
        lastError: 'planted',
        emailRequest: { to: `${userOf(key)}@retention.test` },
      }),
    });
  }
  // Each holds data its kind accepts, as the app would write it (the inbox
  // re-validates on reading); checked here, so a wrong one fails at planting.
  const shiftOfE1 = {
    eventTitle: `${slug} E1`,
    roleName: 'Recepção',
    sectorName: 'Entrada',
    startsAt: '2028-02-27T12:00:00.000Z',
    endsAt: '2028-02-27T14:00:00.000Z',
  };
  const m1InK1 = {
    cycleId: id('K1'),
    cycleName: `${slug} K1`,
    ministryId: id('M1'),
    ministryName: `${slug} M1`,
  };
  const noticeData = (kind: string) => {
    const deletion = {
      module: 'scheduling',
      offSince: '2027-03-01T12:00:00.000Z',
      queuedAt: '2028-01-31T03:00:00.000Z',
      deletionOn: '2028-03-02',
      hasOverdueBill: false,
    };
    const data: Record<string, unknown> = {
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      schedule_published: {
        ...m1InK1,
        churchTimezone: 'America/Sao_Paulo',
        shifts: [shiftOfE1],
      },
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      availability_opened: {
        ...m1InK1,
        checkId: id('AC2'),
        cycleStartDate: '2028-02-01',
        cycleEndDate: '2028-03-31',
      },
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request: {
        ...m1InK1,
        swapRequestId: id('SW1'),
        churchTimezone: 'America/Sao_Paulo',
        volunteerName: `Pessoa ${slug} v2`,
        shift: shiftOfE1,
      },
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_added: {
        membershipId: id('MM1'),
        ministryId: id('M1'),
        ministryName: `${slug} M1`,
        actorName: 'Líder',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Recepção'],
        openChecks: [
          { cycleId: id('K1'), cycleName: `${slug} K1`, checkId: id('AC1') },
        ],
      },
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      module_data_deletion_soon: deletion,
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      module_data_deletion_week: deletion,
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_invitation: {
        ministryInvitationId: id('MI1'),
        ministryId: id('M1'),
        ministryName: `${slug} M1`,
        churchName: slug,
        churchTimezone: 'America/Sao_Paulo',
        inviterName: 'Líder',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Recepção'],
        expiresAt: '2028-03-10T12:00:00.000Z',
        churchLogoUrl: null,
        churchAccent: null,
      },
    };
    const schema =
      notificationKindDataSchemas[
        kind as keyof typeof notificationKindDataSchemas
      ];
    return schema.parse(data[kind]) as Record<string, unknown>;
  };
  for (const [code, kind, isRead, source] of NOTIFICATIONS) {
    const [, , , , key] = OUTBOX.find(([outbox]) => outbox === source) ?? [];
    await db.insert(notification).values({
      id: id(code),
      userId: userOf(key ?? 'own'),
      churchId,
      kind,
      data: noticeData(kind),
      sourceOutboxId: id(source),
      readAt: isRead ? date('2028-02-21T12:00:00Z') : null,
    });
  }

  // Core's log, a transfer out, and Billing's rows: all stay.
  await db.insert(identityAudit).values([
    {
      id: id('IA1'),
      churchId,
      actorId: userOf('ldr'),
      subjectId: userOf('v2'),
      action: 'ministry_membership_ended',
      details: {
        churchMembershipId: id('CM-v2'),
        ministryMembershipId: id('MM2'),
        ministryId: id('M1'),
        retainedRoleIds: [id('R1')],
        withdrawnAvailabilityCheckIds: [id('AC2')],
        beforeStatus: 'active',
        afterStatus: 'inactive',
      },
      correlationId: id('corr-IA1'),
    },
    {
      id: id('IA2'),
      churchId,
      actorId: userOf('own'),
      action: 'module_turned_off',
      details: { module: 'scheduling' },
      correlationId: id('corr-IA2'),
      timestamp: toDate({ instant: OFF_SINCE }),
    },
  ]);
  if (transferTo) {
    const destination = transferTo.churchId;
    const arrived = id('V3-there');
    await buildChurchMembership({
      db,
      id: id('CM-v3-there'),
      churchId: destination,
      userId: userOf('v3'),
      accessLevel: 'member',
    });
    await buildVolunteer({
      db,
      churchId: destination,
      id: arrived,
      userId: userOf('v3'),
    });
    const invitation = await buildMinistryInvitation({
      db,
      churchId: destination,
      ministryId: transferTo.id('M1'),
      inviteeUserId: userOf('v3'),
      inviterId: transferTo.user('own'),
      status: 'accepted',
      acceptedAt: date('2027-12-01T12:00:00Z'),
      expiresAt: date('2027-12-08T12:00:00Z'),
    });
    await db.insert(volunteerTransfer).values({
      id: id('VT1'),
      userId: userOf('v3'),
      sourceChurchId: churchId,
      destinationChurchId: destination,
      sourceVolunteerId: id('V3'),
      destinationVolunteerId: arrived,
      ministryInvitationId: invitation.id,
      withdrawnAssignmentCount: 1,
      endedMembershipCount: 1,
      confirmedAt: date('2027-12-01T12:00:00Z'),
      correlationId: id('corr-VT1'),
    });
  }
  await db.insert(memberCount).values({
    churchId,
    month: date('2027-02-01T00:00:00Z'),
    highestCount: 120,
    countedAt: date('2027-02-28T12:00:00Z'),
  });
  const billId = await insertDueBill({
    churchId,
    month: '2027-02-01',
    dueOn: '2027-02-10',
    // Paid: an unpaid one past its day would refuse turning on (Kit, 2026-12-23).
    status: 'paid',
  });
  await db.insert(billLine).values({
    billId,
    module: 'scheduling',
    kind: 'full',
    firstDay: date('2027-02-01T00:00:00Z'),
    lastDay: date('2027-02-28T00:00:00Z'),
    days: 28,
    unitPriceReais: 99,
    amountCentavos: 9900,
  });
  await db.insert(billedMonth).values({
    churchId,
    month: date('2027-02-01T00:00:00Z'),
    billId,
    settledAt: date('2027-02-09T12:00:00Z'),
  });

  if (isOff) {
    await db
      .update(churchModule)
      .set({
        isOn: false,
        changedAt: toDate({ instant: OFF_SINCE }),
        retentionFrom: toDate({ instant: OFF_SINCE }),
        retentionDeletionOn: '2028-03-02',
        retentionFirstQueuedAt: toDate({ instant: FIRST_WARNED_AT }),
        retentionLastQueuedAt: toDate({ instant: LAST_WARNED_AT }),
        retentionFirstWarnedAt: toDate({ instant: FIRST_WARNED_AT }),
        retentionLastWarnedAt: toDate({ instant: LAST_WARNED_AT }),
      })
      .where(
        and(
          eq(churchModule.churchId, churchId),
          eq(churchModule.module, 'scheduling'),
        ),
      );
  }
  return {
    churchId,
    id,
    user: userOf,
    markers,
    codeOf: (rowId) => codes.get(rowId),
  };
}
