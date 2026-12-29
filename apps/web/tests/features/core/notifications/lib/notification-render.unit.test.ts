import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { Calendar } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resolveNotificationDestination as destinationIn,
  resolveNotificationLinks as linksIn,
} from '@/features/core/notifications/lib/notification-navigation';
import { renderNotification as renderIn } from '@/features/core/notifications/lib/notification-render';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import { notificationCatalog as catalog } from '@/routes/app/-notification-catalog';
import { callerCapabilitiesState } from '@/tests/setup/caller-capabilities';

const { access } = callerCapabilitiesState();

// The catalog the `/app` route hands down.
const renderNotification = (item: GetNotifications200ItemsItem) =>
  renderIn({
    item: { ...item, needsAction: item.needsAction ?? true },
    catalog,
  });
const resolveNotificationDestination = (item: GetNotifications200ItemsItem) =>
  destinationIn({ item, catalog, access });
const resolveNotificationLinks = (item: GetNotifications200ItemsItem) =>
  linksIn({ item, catalog });

vi.mock('sonner', () => ({ toast: { info: vi.fn() } }));

const ID = '22222222-2222-4222-8222-222222222222';
const base = { id: ID, createdAt: '2026-12-20T12:00:00.000Z' };
const availability = {
  cycleId: ID,
  ministryId: ID,
  ministryName: 'Louvor',
  cycleName: 'Dezembro 2026',
  cycleStartDate: '2026-12-01',
  cycleEndDate: '2026-12-31',
};
const published = {
  cycleId: ID,
  cycleName: 'Dezembro 2026',
  ministryId: ID,
  ministryName: 'Louvor',
  churchTimezone: 'America/Sao_Paulo',
  shifts: [
    {
      eventTitle: 'Vigília de Natal',
      startsAt: '2026-12-25T02:30:00.000Z',
      endsAt: '2026-12-25T04:00:00.000Z',
      roleName: 'Violão',
      sectorName: 'Palco',
    },
    {
      eventTitle: 'Culto',
      startsAt: '2026-12-26T12:00:00.000Z',
      endsAt: '2026-12-26T13:00:00.000Z',
      roleName: 'Voz',
      sectorName: 'Coro',
    },
  ],
};

const opened = {
  ...base,
  kind: 'availability_opened',
  data: availability,
} as GetNotifications200ItemsItem;
const reminder = {
  ...base,
  kind: 'availability_reminder',
  data: availability,
} as GetNotifications200ItemsItem;
const schedule = {
  ...base,
  kind: 'schedule_published',
  data: published,
} as GetNotifications200ItemsItem;

afterEach(() => overwriteGetLocale(() => 'en'));

describe('retained scheduling Notifications', () => {
  describe.each([
    'en',
    'pt-BR',
  ] as const)('N3/N4 words in %s, the same keys as the email', (locale) => {
    const language = { locale };
    const days = { startDate: '01/12/2026', endDate: '31/12/2026' };
    const names = { ministryName: 'Louvor', cycleName: 'Dezembro 2026' };
    const render = (kind: string, facts: object) =>
      renderNotification({
        ...base,
        kind,
        data: { ...availability, ...facts },
      } as GetNotifications200ItemsItem);
    const markOnly = () => m.notification_availability_mark_only({}, language);
    const shifts = () =>
      m.notification_availability_shifts_other({ count: 12 }, language);
    const openedBody = () =>
      m.notification_availability_opened_body(
        { shifts: shifts(), ...days },
        language,
      );
    const reminderBody = () =>
      m.notification_availability_reminder_body(
        { shifts: shifts(), ...days },
        language,
      );
    const deadline = { deadline: '20/11/2026' };
    const answerBy = '2026-11-20';

    it('opened: count, span, and mark-only line, in the viewing locale', () => {
      overwriteGetLocale(() => locale);
      const rendered = render('availability_opened', { shiftCount: 12 });

      expect(rendered.title).toBe(
        m.notification_availability_opened_title(names, language),
      );
      expect(rendered).toMatchObject({
        summary: openedBody(),
        details: [{ text: markOnly() }],
        action: m.notification_action_answer({}, language),
      });
    });

    it('opened: always says Answer by, even past the Deadline', () => {
      overwriteGetLocale(() => locale);
      const rendered = render('availability_opened', {
        shiftCount: 12,
        answerBy,
        deadlinePassed: true,
      });

      expect(rendered).toMatchObject({
        summary: openedBody(),
        details: [
          { text: m.notification_availability_answer_by(deadline, language) },
          { text: markOnly() },
        ],
      });
    });

    it('reminder: words the Deadline before and after it passed', () => {
      overwriteGetLocale(() => locale);
      const facts = { shiftCount: 12, answerBy };

      expect(render('availability_reminder', facts).title).toBe(
        m.notification_availability_reminder_title(names, language),
      );
      expect(
        render('availability_reminder', { ...facts, deadlinePassed: false }),
      ).toMatchObject({
        summary: reminderBody(),
        details: [
          { text: m.notification_availability_answer_by(deadline, language) },
          { text: markOnly() },
        ],
        action: m.notification_action_answer({}, language),
      });
      expect(
        render('availability_reminder', { ...facts, deadlinePassed: true }),
      ).toMatchObject({
        summary: reminderBody(),
        details: [
          {
            text: m.notification_availability_deadline_passed(
              deadline,
              language,
            ),
          },
          { text: markOnly() },
        ],
      });
    });

    it('words one Shift in the singular', () => {
      overwriteGetLocale(() => locale);

      expect(render('availability_opened', { shiftCount: 1 }).summary).toBe(
        m.notification_availability_opened_body(
          {
            shifts: m.notification_availability_shifts_one({}, language),
            ...days,
          },
          language,
        ),
      );
    });

    it.each([
      'availability_opened',
      'availability_reminder',
    ])('%s history frozen before the count and Deadline stays readable', (kind) => {
      overwriteGetLocale(() => locale);
      const rendered = render(kind, {});

      expect(rendered).toMatchObject({
        summary: m.notification_availability_span(days, language),
        details: [{ text: markOnly() }],
      });
      expect(JSON.stringify(rendered)).not.toContain('undefined');
    });
  });

  it('distinguishes availability opened from the reminder', () => {
    expect(renderNotification(opened).title).not.toBe(
      renderNotification(reminder).title,
    );
  });

  it('renders the opened title and Cycle days in pt-BR', () => {
    overwriteGetLocale(() => 'pt-BR');

    expect(renderNotification(opened)).toMatchObject({
      title:
        'O ministério Louvor precisa da sua disponibilidade · Dezembro 2026',
      summary: 'De 01/12/2026 a 31/12/2026.',
      details: [
        { text: 'Marque só os turnos em que não pode servir e confirme.' },
      ],
      action: 'Responder',
    });
    expect(renderNotification(reminder).title).toBe(
      'Lembrete: confirme sua disponibilidade · Louvor · Dezembro 2026',
    );
  });

  it.each([
    'en',
    'pt-BR',
  ] as const)('renders every published Shift in %s', (locale) => {
    overwriteGetLocale(() => locale);
    const rendered = renderNotification(schedule);
    const options = { locale };
    expect(rendered.title).toBe(
      m.notification_schedule_published_title(
        { ministryName: 'Louvor' },
        options,
      ),
    );
    expect(rendered.summary).toBe(
      m.notification_schedule_published_body(
        { cycleName: 'Dezembro 2026' },
        options,
      ),
    );
    const [thu, sat] =
      locale === 'en'
        ? ['Thu 24 Dec', 'Sat 26 Dec']
        : ['qui 24 dez', 'sáb 26 dez'];
    // Published lists its Shifts unlabelled.
    expect(rendered.details).toEqual([
      { text: `${thu} · 23:30–01:00 · Vigília de Natal · Violão · Palco` },
      { text: `${sat} · 09:00–10:00 · Culto · Voz · Coro` },
    ]);
    expect(rendered.message).toBeUndefined();
    expect(rendered.action).toBeUndefined();
  });

  it.each([
    'en',
    'pt-BR',
  ] as const)('renders personal Schedule changes in %s, without reading a covered tag', (locale) => {
    overwriteGetLocale(() => locale);
    const [first, second] = published.shifts;
    if (!first || !second) throw new Error('missing shifts');
    // A row written before #1448 may still carry the tag; it is never read.
    const coveredBefore = { ...second, swapRequestCovered: true };
    const item: GetNotifications200ItemsItem = {
      ...base,
      kind: 'schedule_updated',
      category: 'schedules',
      needsAction: false,
      data: {
        cycleId: ID,
        cycleName: published.cycleName,
        ministryId: ID,
        ministryName: published.ministryName,
        churchTimezone: published.churchTimezone,
        changes: [
          { kind: 'added', assignment: first },
          { kind: 'removed', assignment: coveredBefore },
          { kind: 'moved', before: coveredBefore, after: first },
        ],
      },
    };
    const rendered = renderNotification(item);
    const options = { locale };
    expect(rendered.title).toBe(
      m.notification_schedule_updated_title(
        { ministryName: 'Louvor' },
        options,
      ),
    );
    const [thu, sat] =
      locale === 'en'
        ? ['Thu 24 Dec', 'Sat 26 Dec']
        : ['qui 24 dez', 'sáb 26 dez'];
    const vigil = `${thu} · 23:30–01:00 · Vigília de Natal · Violão · Palco`;
    const service = `${sat} · 09:00–10:00 · Culto · Voz · Coro`;
    expect(rendered.summary).toBe(
      m.notification_schedule_updated_body(
        { cycleName: 'Dezembro 2026' },
        options,
      ),
    );
    // Added, removed and moved land on the three labels; no covered tag.
    expect(rendered.details).toEqual([
      { change: 'added', text: vigil },
      { change: 'removed', text: service },
      { change: 'changed', text: `${service} → ${vigil}` },
    ]);
    expect(resolveNotificationDestination(item).target).toEqual({
      to: '/app/my-schedule',
    });
  });

  it.each([
    'availability_opened',
    'availability_reminder',
  ] as const)('%s opens the recipient check when its id was frozen in the data', (kind) => {
    const item: GetNotifications200ItemsItem = {
      ...base,
      kind,
      category: 'availability',
      needsAction: true,
      data: { ...availability, checkId: ID },
    };
    expect(resolveNotificationDestination(item)).toEqual({
      target: { to: '/app/availability/$checkId', params: { checkId: ID } },
      isFallback: false,
    });
  });
});

describe('Cycle ready to prepare Notification (N2)', () => {
  const MINISTRY_A = '33333333-3333-4333-8333-333333333331';
  const MINISTRY_B = '33333333-3333-4333-8333-333333333332';
  const ready = (ministries: { id: string; name: string }[], eventCount = 3) =>
    ({
      ...base,
      kind: 'cycle_ready_to_prepare',
      data: {
        cycleId: ID,
        cycleName: 'Dezembro 2026',
        cycleStartDate: '2026-12-01',
        cycleEndDate: '2026-12-31',
        eventCount,
        ministries,
      },
    }) as GetNotifications200ItemsItem;

  it('renders the Cycle, its inclusive days, Event count and the recipient Ministries in pt-BR', () => {
    overwriteGetLocale(() => 'pt-BR');

    expect(
      renderNotification(
        ready([
          { id: MINISTRY_A, name: 'Louvor' },
          { id: MINISTRY_B, name: 'Kids' },
        ]),
      ),
    ).toEqual({
      title: 'Hora de preparar Dezembro 2026',
      summary:
        'Dezembro 2026 (01/12/2026 – 31/12/2026) foi aberto com 3 eventos para preparar.',
      details: [{ text: 'Seus ministérios: Louvor, Kids' }],
      action: 'Preparar',
    });
  });

  it('uses the singular for one Event and one Ministry', () => {
    overwriteGetLocale(() => 'en');
    const { summary, details } = renderNotification(
      ready([{ id: MINISTRY_A, name: 'Louvor' }], 1),
    );

    expect(summary).toBe(
      'Dezembro 2026 (01/12/2026 – 31/12/2026) was opened with 1 Event to prepare.',
    );
    expect(details).toEqual([{ text: 'Your Ministry: Louvor' }]);
  });

  it("opens a single Ministry's Schedule for the Cycle", () => {
    expect(
      resolveNotificationDestination(
        ready([{ id: MINISTRY_A, name: 'Louvor' }]),
      ),
    ).toEqual({
      target: {
        to: '/app/schedules/$ministryId/$cycleId',
        params: { ministryId: MINISTRY_A, cycleId: ID },
      },
      isFallback: false,
    });
  });

  it('opens the Cycle-preserving picker for several Ministries', () => {
    expect(
      resolveNotificationDestination(
        ready([
          { id: MINISTRY_A, name: 'Louvor' },
          { id: MINISTRY_B, name: 'Kids' },
        ]),
      ),
    ).toEqual({
      target: {
        to: '/app/schedules',
        search: { cycleId: ID, ministryIds: `${MINISTRY_A},${MINISTRY_B}` },
      },
      isFallback: false,
    });
  });
});

describe('Event changed Notification (N10 add)', () => {
  const MINISTRY_A = '33333333-3333-4333-8333-333333333331';
  const MINISTRY_B = '33333333-3333-4333-8333-333333333332';
  const added = (ministries: { id: string; name: string }[]) =>
    ({
      ...base,
      kind: 'event_changed',
      data: {
        cycleId: ID,
        cycleName: 'Outubro',
        eventId: ID,
        eventTitle: 'Vigília',
        adminName: 'Ana',
        churchTimezone: 'America/Sao_Paulo',
        ministries,
        // 22:00Z is 19:00 in America/Sao_Paulo.
        change: {
          kind: 'add',
          start: '2026-10-14T22:00:00.000Z',
          end: '2026-10-15T00:00:00.000Z',
        },
      },
    }) as GetNotifications200ItemsItem;

  it('renders the pt-BR title, admin, Church-Timezone time and Ministries', () => {
    overwriteGetLocale(() => 'pt-BR');
    const { title, summary, details } = renderNotification(
      added([{ id: MINISTRY_A, name: 'Louvor' }]),
    );

    expect(title).toBe('Novo evento em Outubro: Vigília');
    expect(summary).toContain('Ana adicionou em');
    expect(summary).toContain('19:00–21:00');
    // No "Adicionado" label: the Event is new, not the Ministry.
    expect(details).toEqual([{ text: 'Seu ministério: Louvor' }]);
  });

  it('renders the English anchor title', () => {
    overwriteGetLocale(() => 'en');

    expect(
      renderNotification(added([{ id: MINISTRY_A, name: 'A' }])).title,
    ).toBe('New event in Outubro: Vigília');
  });

  it('opens one Ministry Schedule, or the Cycle-preserving picker for several', () => {
    expect(
      resolveNotificationDestination(added([{ id: MINISTRY_A, name: 'A' }])),
    ).toEqual({
      target: {
        to: '/app/schedules/$ministryId/$cycleId',
        params: { ministryId: MINISTRY_A, cycleId: ID },
      },
      isFallback: false,
    });
    expect(
      resolveNotificationDestination(
        added([
          { id: MINISTRY_A, name: 'A' },
          { id: MINISTRY_B, name: 'B' },
        ]),
      ),
    ).toEqual({
      target: {
        to: '/app/schedules',
        search: { cycleId: ID, ministryIds: `${MINISTRY_A},${MINISTRY_B}` },
      },
      isFallback: false,
    });
  });

  it('renders a pt-BR move: new time in the title, old time and count in the body, one line per Ministry', () => {
    overwriteGetLocale(() => 'pt-BR');
    const moved = {
      ...base,
      kind: 'event_changed',
      data: {
        cycleId: ID,
        cycleName: 'Outubro',
        eventId: ID,
        eventTitle: 'Vigília',
        adminName: 'Ana',
        churchTimezone: 'America/Sao_Paulo',
        ministries: [
          { id: MINISTRY_A, name: 'Louvor' },
          { id: MINISTRY_B, name: 'Recepção' },
        ],
        change: {
          kind: 'move',
          previousStart: '2026-10-14T22:00:00.000Z',
          previousEnd: '2026-10-15T00:00:00.000Z',
          start: '2026-10-21T22:00:00.000Z',
          end: '2026-10-22T00:00:00.000Z',
          volunteerCount: 1,
          impacts: [
            {
              ministryId: MINISTRY_A,
              ministryName: 'Louvor',
              volunteerCount: 1,
              answersGiven: true,
            },
            {
              ministryId: MINISTRY_B,
              ministryName: 'Recepção',
              volunteerCount: 0,
              answersGiven: false,
            },
          ],
        },
      },
    } as GetNotifications200ItemsItem;

    const { title, summary, details } = renderNotification(moved);

    expect(title).toMatch(/^Alterado: Vigília → .*19:00–21:00$/);
    expect(summary).toContain('Ana alterou o horário, que era');
    expect(summary).toContain('1 dos seus voluntários foi afetado');
    expect(details).toEqual([
      {
        change: 'changed',
        text: `Louvor: 1 voluntário afetado · ${m.prepare_answers_coverage_note({}, { locale: 'pt-BR' })}`,
      },
      { change: 'changed', text: 'Recepção: 0 voluntários afetados' },
    ]);
  });
});

describe('Event cancelled Notifications (N9 and N10 cancel)', () => {
  const MINISTRY_A = '33333333-3333-4333-8333-333333333331';
  const MINISTRY_B = '33333333-3333-4333-8333-333333333332';
  const cancelled = {
    ...base,
    kind: 'event_cancelled',
    data: {
      cycleId: ID,
      eventId: ID,
      eventTitle: 'Vigília de Natal',
      start: '2026-12-25T02:30:00.000Z',
      churchTimezone: 'America/Sao_Paulo',
      shifts: published.shifts,
    },
  } as GetNotifications200ItemsItem;

  it('renders N9 in pt-BR with the Church-Timezone day and every Shift line, opening My schedule', () => {
    overwriteGetLocale(() => 'pt-BR');
    const { title, summary, details } = renderNotification(cancelled);

    // 02:30Z on the 25th is 23:30 on the 24th in São Paulo.
    expect(title).toBe('Cancelado: Vigília de Natal · qui 24 dez');
    // The row and the bell show the summary alone: it names what was lost.
    expect(summary).toBe(
      'Por isso você não serve mais em: qui 24 dez · 23:30–01:00 · Vigília de Natal · Violão · Palco; sáb 26 dez · 09:00–10:00 · Culto · Voz · Coro',
    );
    expect(details).toEqual([
      {
        change: 'removed',
        text: 'qui 24 dez · 23:30–01:00 · Vigília de Natal · Violão · Palco',
      },
      {
        change: 'removed',
        text: 'sáb 26 dez · 09:00–10:00 · Culto · Voz · Coro',
      },
    ]);
    expect(resolveNotificationDestination(cancelled)).toEqual({
      target: { to: '/app/my-schedule' },
      isFallback: false,
    });
  });

  it('renders the N10 cancel variant: same title, bounds, one told line per Ministry, opening the picker', () => {
    overwriteGetLocale(() => 'pt-BR');
    const changed = {
      ...base,
      kind: 'event_changed',
      data: {
        cycleId: ID,
        cycleName: 'Outubro',
        eventId: ID,
        eventTitle: 'Vigília',
        adminName: 'Ana',
        churchTimezone: 'America/Sao_Paulo',
        ministries: [
          { id: MINISTRY_A, name: 'Louvor' },
          { id: MINISTRY_B, name: 'Recepção' },
        ],
        change: {
          kind: 'cancel',
          start: '2026-10-14T22:00:00.000Z',
          end: '2026-10-15T00:00:00.000Z',
          impacts: [
            {
              ministryId: MINISTRY_A,
              ministryName: 'Louvor',
              volunteerCount: 1,
            },
            {
              ministryId: MINISTRY_B,
              ministryName: 'Recepção',
              volunteerCount: 0,
            },
          ],
        },
      },
    } as GetNotifications200ItemsItem;

    const { title, summary, details } = renderNotification(changed);

    expect(title).toBe('Cancelado: Vigília · qua 14 out');
    expect(summary).toContain('19:00–21:00');
    expect(details).toEqual([
      {
        change: 'removed',
        text: 'Louvor: Ana cancelou. 1 dos seus voluntários foi avisado.',
      },
      {
        change: 'removed',
        text: 'Recepção: Ana cancelou. 0 dos seus voluntários foram avisados.',
      },
    ]);
    expect(resolveNotificationDestination(changed)).toMatchObject({
      target: { to: '/app/schedules' },
    });
  });
});

describe('Ministry invitation Notification (N1)', () => {
  const pt = { locale: 'pt-BR' } as const;
  const offer = {
    ...base,
    kind: 'ministry_invitation',
    data: {
      ministryInvitationId: ID,
      ministryId: ID,
      ministryName: 'Louvor',
      churchName: 'Igreja Graça',
      churchTimezone: 'America/Sao_Paulo',
      inviterName: 'Ana <b>Souza</b>',
      ministryAccessLevel: 'volunteer',
      roleNames: ['Violão', 'Voz'],
      // 02:00Z is 23:00 the evening before in America/Sao_Paulo.
      expiresAt: '2026-11-09T02:00:00.000Z',
    },
  } as GetNotifications200ItemsItem;
  const names = {
    inviterName: 'Ana <b>Souza</b>',
    ministryName: 'Louvor',
    churchName: 'Igreja Graça',
  };

  it("renders T1's inviter-led serve offer with Roles, and Church-Timezone expiry in pt-BR", () => {
    overwriteGetLocale(() => 'pt-BR');

    expect(renderNotification(offer)).toEqual({
      title: m.email_invitation_serve_title(names, pt),
      summary: m.email_invitation_serve_body_inviter(names, pt),
      details: [
        { text: m.email_invitation_roles({ roles: 'Violão, Voz' }, pt) },
        {
          text: m.email_invitation_expires(
            { expiresAt: '08/11/2026 23:00' },
            pt,
          ),
        },
      ],
      action: 'Aceitar',
    });
  });

  it('renders the lead offer without a Roles line for a zero-Role leader', () => {
    overwriteGetLocale(() => 'pt-BR');
    const leader = {
      ...offer,
      data: { ...offer.data, ministryAccessLevel: 'leader', roleNames: [] },
    } as GetNotifications200ItemsItem;

    const rendered = renderNotification(leader);

    expect(rendered.title).toBe(m.email_invitation_lead_title(names, pt));
    expect(rendered.summary).toBe(
      m.email_invitation_lead_body_inviter(names, pt),
    );
    expect(rendered.details).toEqual([
      {
        text: m.email_invitation_expires({ expiresAt: '08/11/2026 23:00' }, pt),
      },
    ]);
  });
});

describe('Swap request Notification (N7)', () => {
  const swap = {
    ...base,
    kind: 'swap_request',
    data: {
      swapRequestId: ID,
      cycleId: ID,
      ministryId: ID,
      ministryName: 'Recepção',
      churchTimezone: 'America/Sao_Paulo',
      volunteerName: 'Maria Souza',
      shift: {
        eventTitle: 'Culto',
        roleName: 'Recepcionista',
        sectorName: 'Portaria',
        startsAt: '2030-10-13T13:00:00.000Z',
        endsAt: '2030-10-13T15:00:00.000Z',
      },
      note: 'João cobre',
    },
  } as GetNotifications200ItemsItem;

  it('renders the Volunteer, Ministry, Shift line and note in pt-BR and opens the board', () => {
    overwriteGetLocale(() => 'pt-BR');
    const pt = { locale: 'pt-BR' } as const;

    const words = renderNotification(swap);

    expect(words.title).toBe(
      m.notification_swap_request_title({ volunteerName: 'Maria Souza' }, pt),
    );
    expect(words.summary).toBe(
      m.notification_swap_request_body(
        {
          ministryName: 'Recepção',
          shift: 'dom 13 out · 10:00–12:00 · Culto · Recepcionista · Portaria',
        },
        pt,
      ),
    );
    expect(words.message).toBe(
      m.notification_swap_request_note({ note: 'João cobre' }, pt),
    );
    expect(words.action).toBe('Resolver');
    expect(resolveNotificationDestination(swap)).toEqual({
      target: {
        to: '/app/schedules/$ministryId/$cycleId/assign',
        params: { ministryId: ID, cycleId: ID },
        // The same deep link the email carries.
        search: { swapRequest: ID },
      },
      isFallback: false,
    });
  });
});

describe('Swap request answered Notification (N8)', () => {
  const answered = (reply?: string) =>
    ({
      ...base,
      kind: 'swap_request_answered',
      data: {
        assignmentId: ID,
        ministryId: ID,
        ministryName: 'Louvor',
        leaderName: 'Lídia',
        churchTimezone: 'America/Sao_Paulo',
        shift: {
          eventTitle: 'Culto',
          roleName: 'Violão',
          sectorName: 'Palco',
          startsAt: '2026-12-13T13:30:00.000Z',
          endsAt: '2026-12-13T15:00:00.000Z',
        },
        reply,
      },
    }) as GetNotifications200ItemsItem;

  it('renders the kept Shift and the reply in pt-BR, and opens the Assignment page', () => {
    overwriteGetLocale(() => 'pt-BR');
    const item = answered('Fica com a gente');

    expect(renderNotification(item)).toEqual({
      title: 'Seu pedido de troca foi respondido',
      summary:
        'Lídia manteve você em: dom 13 dez · 10:30–12:00 · Culto · Violão · Palco',
      details: [{ text: 'Você pode pedir de novo pelo turno.' }],
      message: 'Resposta: Fica com a gente',
    });
    expect(resolveNotificationDestination(item)).toEqual({
      target: {
        to: '/app/my-schedule/$assignmentId',
        params: { assignmentId: ID },
      },
      isFallback: false,
    });
  });

  it('omits the reply line when there is none', () => {
    overwriteGetLocale(() => 'en');
    expect(renderNotification(answered()).message).toBeUndefined();
  });
});

describe('Notices about a hidden Event', () => {
  // The server blanks every title and marks the notice hidden.
  const shift = { ...published.shifts[0], eventTitle: '', ministryName: 'Som' };
  const base9 = {
    cycleId: ID,
    eventId: ID,
    eventTitle: '',
    hidden: true,
    start: '2026-12-25T02:30:00.000Z',
    churchTimezone: 'America/Sao_Paulo',
    shifts: [shift],
  };
  const n9 = (data: object) =>
    ({
      ...base,
      kind: 'event_cancelled',
      data: { ...base9, ...data },
    }) as GetNotifications200ItemsItem;
  const n10 = (change: object, scope: object = {}) =>
    ({
      ...base,
      kind: 'event_changed',
      data: {
        ...base9,
        cycleName: 'Dezembro',
        adminName: 'Ana',
        ministries: [{ id: ID, name: 'Som' }],
        change: {
          start: '2026-12-25T02:30:00.000Z',
          end: '2026-12-25T04:00:00.000Z',
          ...change,
        },
        ...scope,
      },
    }) as unknown as GetNotifications200ItemsItem;

  it.each([
    ['en', {}, 'The Thursday event on 24 Dec at 23:30 was cancelled'],
    ['pt-BR', {}, 'O evento de quinta-feira, 24 dez, às 23:30, foi cancelado'],
    [
      'en',
      { eventTimeBlockId: ID },
      'The Thursday 23:30 time block was cancelled',
    ],
    [
      'pt-BR',
      { eventTimeBlockId: ID },
      'O horário de quinta-feira às 23:30 foi cancelado',
    ],
  ] as const)('names only the day and start time (%s, %j)', (locale, scope, expected) => {
    overwriteGetLocale(() => locale);
    const cancel = { kind: 'cancel', impacts: [] };

    expect(renderNotification(n9(scope)).title).toBe(expected);
    expect(renderNotification(n10(cancel, scope)).title).toBe(expected);
  });

  it('lists the Volunteer own Ministry and Role on each N9 line', () => {
    overwriteGetLocale(() => 'en');

    // One line finishes the body's sentence, so no details repeat it.
    const { summary, details } = renderNotification(n9({}));
    expect(summary).toContain(': Thu 24 Dec · 23:30–01:00 · Som · Violão');
    expect(details).toEqual([]);
  });

  it('calls the Event by its weekday in an older add notice', () => {
    overwriteGetLocale(() => 'en');

    expect(renderNotification(n10({ kind: 'add' })).title).toBe(
      'New event in Dezembro: Thursday event',
    );
  });
});

describe('Swap request cover notices', () => {
  const shift = {
    eventTitle: 'Culto',
    roleName: 'Violão',
    sectorName: 'Palco',
    startsAt: '2026-12-13T13:30:00.000Z',
    endsAt: '2026-12-13T15:00:00.000Z',
  };
  const covered = (message?: string) =>
    ({
      ...base,
      kind: 'swap_request_covered',
      data: {
        swapRequestId: ID,
        ministryId: ID,
        ministryName: 'Louvor',
        leaderName: 'Lídia',
        churchTimezone: 'America/Sao_Paulo',
        shift,
        message,
      },
    }) as GetNotifications200ItemsItem;
  const placed = (message?: string) =>
    ({
      ...base,
      kind: 'swap_request_placed',
      data: {
        assignmentId: ID,
        ministryId: ID,
        ministryName: 'Louvor',
        churchTimezone: 'America/Sao_Paulo',
        shift,
        message,
      },
    }) as GetNotifications200ItemsItem;

  it('tells the covered requester who took them off and the message, and opens My schedule', () => {
    overwriteGetLocale(() => 'pt-BR');
    const item = covered('Obrigada por avisar');

    expect(renderNotification(item)).toEqual({
      title: 'Seu pedido de troca foi atendido',
      summary:
        'Lídia tirou você de: dom 13 dez · 10:30–12:00 · Culto · Violão · Palco',
      details: [],
      message: 'Mensagem: Obrigada por avisar',
    });
    expect(resolveNotificationDestination(item)).toEqual({
      target: { to: '/app/my-schedule' },
      isFallback: false,
    });
  });

  it('leaves the message line out of the covered notice when there is none', () => {
    overwriteGetLocale(() => 'en');
    expect(renderNotification(covered())).toEqual({
      title: 'Your swap request was covered',
      summary:
        'Lídia took you off: Sun 13 Dec · 10:30–12:00 · Culto · Violão · Palco',
      details: [],
    });
  });

  it('tells the newly placed person the Ministry, Shift and message, and opens the Assignment', () => {
    overwriteGetLocale(() => 'pt-BR');
    const item = placed('Bem-vinda');

    expect(renderNotification(item)).toEqual({
      title: 'Você vai substituir alguém · Louvor',
      summary: 'dom 13 dez · 10:30–12:00 · Culto · Violão · Palco',
      details: [],
      message: 'Mensagem: Bem-vinda',
    });
    expect(resolveNotificationDestination(item)).toEqual({
      target: {
        to: '/app/my-schedule/$assignmentId',
        params: { assignmentId: ID },
      },
      isFallback: false,
    });
  });

  it('leaves the message line out of the placed notice when there is none', () => {
    overwriteGetLocale(() => 'en');
    expect(renderNotification(placed())).toEqual({
      title: 'You are stepping in for someone · Louvor',
      summary: 'Sun 13 Dec · 10:30–12:00 · Culto · Violão · Palco',
      details: [],
    });
  });
});

describe('removed from a Ministry', () => {
  const removed = (message?: string) =>
    ({
      ...base,
      kind: 'ministry_removed',
      data: {
        membershipId: ID,
        ministryId: ID,
        ministryName: 'Louvor',
        actorName: 'Ada Lima',
        message,
      },
    }) as GetNotifications200ItemsItem;

  it('tells the person who removed them and the message in pt-BR, opening Início', () => {
    overwriteGetLocale(() => 'pt-BR');
    const item = removed('Obrigado por tudo');

    expect(renderNotification(item)).toEqual({
      title: 'Você não faz mais parte de Louvor',
      summary: 'Ada Lima removeu você do ministério.',
      details: [],
      message: 'Mensagem: Obrigado por tudo',
    });
    expect(resolveNotificationDestination(item)).toEqual({
      target: { to: '/app' },
      isFallback: false,
    });
  });

  it('speaks English and leaves the message line out when there is none', () => {
    overwriteGetLocale(() => 'en');

    expect(renderNotification(removed())).toEqual({
      title: 'You are no longer part of Louvor',
      summary: 'Ada Lima removed you from the Ministry.',
      details: [],
    });
  });
});

describe('leader level changed in a Ministry', () => {
  const levelChanged = (ministryAccessLevel: 'leader' | 'volunteer') =>
    ({
      ...base,
      kind: 'ministry_leader_level_changed',
      data: {
        membershipId: ID,
        ministryId: ID,
        ministryName: 'Louvor',
        ministryAccessLevel,
      },
    }) as GetNotifications200ItemsItem;

  it('tells a new leader in pt-BR, opening the Ministry', () => {
    overwriteGetLocale(() => 'pt-BR');
    const item = levelChanged('leader');

    expect(renderNotification(item)).toEqual({
      title: 'Agora você é líder de Louvor',
      summary: 'Você agora cuida das escalas e das pessoas deste ministério.',
      details: [{ text: 'Abrir o ministério' }],
    });
    expect(resolveNotificationDestination(item)).toEqual({
      target: {
        to: '/app/ministries/$ministryId',
        params: { ministryId: ID },
      },
      isFallback: false,
    });
  });

  it('tells a leader made volunteer in pt-BR, opening Início', () => {
    overwriteGetLocale(() => 'pt-BR');
    const item = levelChanged('volunteer');

    expect(renderNotification(item)).toEqual({
      title: 'Você agora é voluntário em Louvor',
      summary: 'Você continua servindo, mas não cuida mais do ministério.',
      details: [],
    });
    expect(resolveNotificationDestination(item)).toEqual({
      target: { to: '/app' },
      isFallback: false,
    });
  });

  it('speaks English in both directions', () => {
    overwriteGetLocale(() => 'en');

    expect(renderNotification(levelChanged('leader'))).toEqual({
      title: 'You are now a leader of Louvor',
      summary: 'You now look after the schedules and people of this Ministry.',
      details: [{ text: 'Open the ministry' }],
    });
    expect(renderNotification(levelChanged('volunteer'))).toEqual({
      title: 'You are now a volunteer in Louvor',
      summary: 'You still serve, but you no longer look after the Ministry.',
      details: [],
    });
  });
});

describe('a new leader told while the Church had Scheduling off', () => {
  // Nothing else in the app's data says it: only what the notice stored.
  const item = {
    ...base,
    kind: 'ministry_leader_level_changed',
    data: {
      membershipId: ID,
      ministryId: ID,
      ministryName: 'Louvor',
      ministryAccessLevel: 'leader',
      peopleOnly: true,
    },
  } as GetNotifications200ItemsItem;

  it.each([
    [
      'pt-BR',
      'Agora você é líder de Louvor',
      'Você agora cuida das pessoas deste ministério.',
      'Abrir o ministério',
    ],
    [
      'en',
      'You are now a leader of Louvor',
      'You now look after the people of this Ministry.',
      'Open the ministry',
    ],
  ] as const)('says nothing of schedules in %s', (locale, title, summary, open) => {
    overwriteGetLocale(() => locale);

    expect(renderNotification(item)).toEqual({
      title,
      summary,
      details: [{ text: open }],
    });
  });
});

describe('added to a Ministry', () => {
  const added = (
    ministryAccessLevel: 'leader' | 'volunteer',
    roleNames: string[],
  ) =>
    ({
      ...base,
      kind: 'ministry_added',
      data: {
        membershipId: ID,
        ministryId: ID,
        ministryName: 'Louvor',
        actorName: 'Ada Lima',
        ministryAccessLevel,
        roleNames,
      },
    }) as GetNotifications200ItemsItem;

  it('tells a volunteer who added them and as which Roles in pt-BR, opening Início', () => {
    overwriteGetLocale(() => 'pt-BR');
    const item = added('volunteer', ['Violão', 'Vocal']);

    expect(renderNotification(item)).toEqual({
      title: 'Você agora faz parte de Louvor',
      summary: 'Ada Lima adicionou você como Violão e Vocal.',
      details: [],
    });
    expect(resolveNotificationDestination(item)).toEqual({
      target: { to: '/app' },
      isFallback: false,
    });
  });

  it('tells a new leader they lead it in pt-BR, Roles aside', () => {
    overwriteGetLocale(() => 'pt-BR');

    expect(renderNotification(added('leader', ['Vocal']))).toMatchObject({
      title: 'Você agora faz parte de Louvor',
      summary: 'Ada Lima adicionou você como líder do ministério.',
    });
  });

  it('speaks English at both levels', () => {
    overwriteGetLocale(() => 'en');

    expect(
      renderNotification(added('volunteer', ['Guitar', 'Vocals'])),
    ).toEqual({
      title: 'You are now part of Louvor',
      summary: 'Ada Lima added you as Guitar and Vocals.',
      details: [],
    });
    expect(renderNotification(added('leader', []))).toMatchObject({
      summary: 'Ada Lima added you as Ministry leader.',
    });
  });

  const CHECK = '33333333-3333-4333-8333-333333333333';
  const MARCH = '44444444-4444-4444-8444-444444444444';
  const APRIL = '55555555-5555-4555-8555-555555555555';
  const withOpen = (open: object) =>
    ({
      ...added('volunteer', ['Vocal']),
      data: { ...added('volunteer', ['Vocal']).data, ...open },
    }) as GetNotifications200ItemsItem;

  it('lists one line per open check and published Schedule, each linking to it', () => {
    overwriteGetLocale(() => 'pt-BR');
    const item = withOpen({
      openChecks: [{ cycleId: MARCH, cycleName: 'Março', checkId: CHECK }],
      publishedSchedules: [{ cycleId: APRIL, cycleName: 'Abril' }],
    });

    expect(renderNotification(item)).toMatchObject({
      summary: 'Ada Lima adicionou você como Vocal.',
      details: [
        { text: 'Responda sua disponibilidade para Março' },
        { text: 'A escala de Abril já está publicada' },
      ],
    });
    expect(resolveNotificationLinks(item)).toEqual([
      {
        label: 'Responda sua disponibilidade para Março',
        target: {
          to: '/app/availability/$checkId',
          params: { checkId: CHECK },
        },
      },
      {
        label: 'A escala de Abril já está publicada',
        target: {
          to: '/app/my-schedule/$ministryId/$cycleId',
          params: { ministryId: ID, cycleId: APRIL },
        },
      },
    ]);
    expect(resolveNotificationDestination(item)).toEqual({
      target: { to: '/app' },
      isFallback: false,
    });
  });

  it('speaks English on the open lines', () => {
    overwriteGetLocale(() => 'en');
    const item = withOpen({
      openChecks: [{ cycleId: MARCH, cycleName: 'March', checkId: CHECK }],
      publishedSchedules: [{ cycleId: APRIL, cycleName: 'April' }],
    });

    expect(resolveNotificationLinks(item).map(({ label }) => label)).toEqual([
      'Answer your availability for March',
      'The April schedule is already published',
    ]);
  });

  it('lists nothing open for empty lists or a row stored before them', () => {
    overwriteGetLocale(() => 'pt-BR');
    const empty = withOpen({ openChecks: [], publishedSchedules: [] });
    const old = added('volunteer', ['Vocal']);

    for (const item of [empty, old]) {
      expect(renderNotification(item)).toMatchObject({
        summary: 'Ada Lima adicionou você como Vocal.',
        details: [],
      });
      expect(resolveNotificationLinks(item)).toEqual([]);
    }
  });

  it('says volunteer when no Role is held any more', () => {
    overwriteGetLocale(() => 'en');

    expect(renderNotification(added('volunteer', []))).toMatchObject({
      summary: 'Ada Lima added you as a volunteer.',
    });
  });
});

describe('verb tags and a kind this build does not know', () => {
  const pt = { locale: 'pt-BR' } as const;

  it('drops the tag once what it asks for is settled, and keeps the words', () => {
    const open = renderNotification({ ...opened, needsAction: true });
    const settled = renderNotification({ ...opened, needsAction: false });

    expect(open.action).toBe(m.notification_action_answer());
    expect(settled).toEqual({ ...open, action: undefined });
  });

  it('tags only the four kinds that need the person, with a fixed verb', () => {
    overwriteGetLocale(() => 'pt-BR');
    const tagOf = (kind: string, data: object) =>
      renderNotification({
        ...base,
        kind,
        data,
      } as GetNotifications200ItemsItem).action;
    const ready = {
      cycleId: ID,
      cycleName: 'Dezembro 2026',
      cycleStartDate: '2026-12-01',
      cycleEndDate: '2026-12-31',
      eventCount: 1,
      ministries: [],
    };
    const invitation = {
      ministryInvitationId: ID,
      ministryId: ID,
      ministryName: 'Louvor',
      churchName: 'Igreja Graça',
      churchLogoUrl: null,
      churchAccent: null,
      churchTimezone: 'America/Sao_Paulo',
      inviterName: 'Ana Souza',
      ministryAccessLevel: 'volunteer',
      roleNames: ['Voz'],
      expiresAt: '2026-12-20T13:00:00.000Z',
    };

    expect(tagOf('cycle_ready_to_prepare', ready)).toBe(
      m.notification_action_prepare({}, pt),
    );
    expect(tagOf('availability_opened', availability)).toBe('Responder');
    expect(tagOf('availability_reminder', availability)).toBe('Responder');
    expect(tagOf('ministry_invitation', invitation)).toBe('Aceitar');
    expect(tagOf('schedule_published', published)).toBeUndefined();
    overwriteGetLocale(() => 'en');
    expect(tagOf('availability_opened', availability)).toBe('Answer');
    expect(tagOf('cycle_ready_to_prepare', ready)).toBe('Prepare');
    expect(tagOf('ministry_invitation', invitation)).toBe('Accept');
  });

  it('keeps an unknown kind readable, untagged and marked unknown', () => {
    overwriteGetLocale(() => 'pt-BR');
    const later = {
      ...base,
      kind: 'from_a_later_build',
      category: 'schedules',
      needsAction: false,
      data: {},
    } as unknown as GetNotifications200ItemsItem;

    expect(renderNotification(later)).toEqual({
      title: m.notification_unknown_title({}, pt),
      summary: m.notification_unknown_body({}, pt),
      details: [],
      unknownKind: true,
    });
  });
});

describe('Billing Notifications that open a page', () => {
  it.each([
    ['member_range_approaching', '/app/billing'],
    ['member_range_crossed', '/app/billing'],
    ['price_change', '/app/billing'],
    ['terms_version', '/app/modules'],
  ])('opens %s where its email button does', (kind, to) => {
    const item = { ...base, kind, data: {} } as GetNotifications200ItemsItem;

    expect(resolveNotificationDestination(item).target).toEqual({ to });
  });
});

describe('the Eventos category', () => {
  it('is a plain calendar: not every event message is a cancellation', () => {
    expect(catalog.categories.events.Icon).toBe(Calendar);
  });
});
