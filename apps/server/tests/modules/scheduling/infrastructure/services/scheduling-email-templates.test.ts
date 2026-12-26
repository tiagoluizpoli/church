import { m } from '@church/i18n/messages';
import type { CalendarDay, Instant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import type { PrepareEmailFromInput } from '@/modules/core/domain/contracts/infrastructure/email-templates';
import { prepareEmail as prepareFromTemplates } from '@/modules/core/infrastructure/services/email-templates';
import type {
  AvailabilityEmail,
  SchedulingEmailPayload,
} from '@/modules/scheduling/domain/contracts/infrastructure/scheduling-email-sender';

const prepareEmail = (
  input: Omit<PrepareEmailFromInput<SchedulingEmailPayload>, 'templates'>,
) => prepareFromTemplates({ ...input, templates: emailTemplates });

const appName = 'Igreja App';

const ptBR = { locale: 'pt-BR' } as const;
const from = 'church@example.com';

const cycleDays = {
  cycleStartDate: '2026-12-01' as CalendarDay,
  cycleEndDate: '2026-12-31' as CalendarDay,
};

describe('prepareEmail — retained scheduling Notifications (N3–N5)', () => {
  const member = {
    to: 'member@example.com',
    churchName: 'Igreja & <Graça>',
    churchLogoUrl: null,
    churchAccent: null,
    recipientFirstName: 'João',
  };

  describe('N3/N4 availability wording', () => {
    const ministryName = 'Louvor & <Banda>';
    const cycleName = 'Dezembro';
    const days = { startDate: '01/12/2026', endDate: '31/12/2026' };
    const facts = {
      ...member,
      ministryName,
      cycleName,
      ...cycleDays,
      actionUrl: 'https://app.church.test/dashboard?section=availability',
    };

    function render(payload: AvailabilityEmail) {
      return prepareEmail({
        payload,
        from: 'church@example.com',
        locale: 'pt-BR',
        appName,
      }).request;
    }

    const shiftWords = m.notification_availability_shifts_other(
      { count: 12 },
      ptBR,
    );
    const openedBody = m.notification_availability_opened_body(
      { shifts: shiftWords, ...days },
      ptBR,
    );
    const reminderBody = m.notification_availability_reminder_body(
      { shifts: shiftWords, ...days },
      ptBR,
    );
    const markOnly = m.notification_availability_mark_only({}, ptBR);
    const answerBy = m.notification_availability_answer_by(
      { deadline: '20/11/2026' },
      ptBR,
    );
    const deadlinePassed = m.notification_availability_deadline_passed(
      { deadline: '20/11/2026' },
      ptBR,
    );

    it('uses the #389 pt-BR text, with no gendered article before the Ministry', () => {
      const opened = render({
        kind: 'availability.opened',
        ...facts,
        ministryName: 'Louvor',
        shiftCount: 2,
        answerBy: '2026-11-20' as CalendarDay,
      });
      const reminder = render({
        kind: 'availability.reminder',
        ...facts,
        ministryName: 'Louvor',
        shiftCount: 1,
        answerBy: '2026-11-20' as CalendarDay,
        deadlinePassed: true,
      });

      expect(opened.subject).toBe(
        'O ministério Louvor precisa da sua disponibilidade · Dezembro',
      );
      expect(opened.text).toContain('2 turnos de 01/12/2026 a 31/12/2026.');
      expect(opened.text).toContain('Responda até 20/11/2026.');
      expect(opened.text).toContain(
        'Marque só os turnos em que não pode servir e confirme.',
      );
      expect(opened.html).toContain('>Responder</a>');
      expect(reminder.subject).toBe(
        'Lembrete: confirme sua disponibilidade · Louvor · Dezembro',
      );
      expect(reminder.text).toContain('1 turno de 01/12/2026 a 31/12/2026.');
      expect(reminder.text).toContain(
        'O prazo era 20/11/2026, mas seu líder ainda precisa da sua resposta.',
      );
    });

    it('opened: Shift count, span and mark-only line, the Deadline only when set', () => {
      const without = render({
        kind: 'availability.opened',
        ...facts,
        shiftCount: 12,
      });
      const withDeadline = render({
        kind: 'availability.opened',
        ...facts,
        shiftCount: 12,
        answerBy: '2026-11-20' as CalendarDay,
      });

      expect(without.subject).toBe(
        m.notification_availability_opened_title(
          { ministryName, cycleName },
          ptBR,
        ),
      );
      expect(without.text).toContain(openedBody);
      expect(without.text).toContain(markOnly);
      expect(without.text).not.toContain(answerBy);
      expect(withDeadline.text).toContain(answerBy);
      expect(withDeadline.text).toContain(markOnly);
    });

    it('opened: always says Answer by, even past the Deadline for a newly eligible Volunteer', () => {
      const { text } = render({
        kind: 'availability.opened',
        ...facts,
        shiftCount: 12,
        answerBy: '2026-11-20' as CalendarDay,
        deadlinePassed: true,
      });

      expect(text).toContain(answerBy);
      expect(text).not.toContain(deadlinePassed);
    });

    it('reminder: no Deadline, before it and after it', () => {
      const reminder = {
        kind: 'availability.reminder',
        ...facts,
        shiftCount: 12,
      } as const;
      const deadline = { answerBy: '2026-11-20' as CalendarDay };
      const without = render(reminder);
      const before = render({
        ...reminder,
        ...deadline,
        deadlinePassed: false,
      });
      const after = render({ ...reminder, ...deadline, deadlinePassed: true });

      expect(without.subject).toBe(
        m.notification_availability_reminder_title(
          { ministryName, cycleName },
          ptBR,
        ),
      );
      expect(without.text).toContain(reminderBody);
      expect(without.text).not.toContain(answerBy);
      expect(without.text).not.toContain(deadlinePassed);
      expect(before.text).toContain(answerBy);
      expect(before.text).not.toContain(deadlinePassed);
      expect(after.text).toContain(deadlinePassed);
      expect(after.text).not.toContain(answerBy);
    });

    it('words one Shift in the singular', () => {
      expect(
        render({ kind: 'availability.opened', ...facts, shiftCount: 1 }).text,
      ).toContain(
        m.notification_availability_opened_body(
          {
            shifts: m.notification_availability_shifts_one({}, ptBR),
            ...days,
          },
          ptBR,
        ),
      );
    });

    it('renders a row frozen before the Shift count from the Cycle span alone', () => {
      const { text } = render({ kind: 'availability.opened', ...facts });

      expect(text).toContain(m.notification_availability_span(days, ptBR));
      expect(text).toContain(markOnly);
      expect(text).not.toContain('undefined');
    });

    it('escapes every interpolated value in the HTML and keeps the plain text intact', () => {
      const { html, text, from } = render({
        kind: 'availability.opened',
        ...facts,
        cycleName: '<i>Dezembro</i>',
        shiftCount: 12,
      });

      expect(html).toContain('Louvor &amp; &lt;Banda&gt;');
      expect(html).toContain('&lt;i&gt;Dezembro&lt;/i&gt;');
      expect(html).not.toContain('<Banda>');
      expect(html).not.toContain('<i>Dezembro');
      expect(html).not.toContain('&amp;amp;');
      expect(text).toContain('Louvor & <Banda>');
      expect(text).toContain('<i>Dezembro</i>');
      expect(html).toContain(`<a href="${facts.actionUrl}"`);
      expect(html).toContain(`>${m.email_availability_action({}, ptBR)}</a>`);
      expect(text).toContain(`: ${facts.actionUrl}`);
      expect(from).toBe('"Igreja & <Graça>" <church@example.com>');
      expect(text).toContain(
        m.email_greeting_notification({ firstName: 'João' }, ptBR),
      );
      expect(text).toContain(
        m.email_footer_membership({ churchName: member.churchName }, ptBR),
      );
    });
  });

  it.each([
    'en',
    'pt-BR',
  ] as const)('renders every published Shift in %s with escaped HTML and a full text link', (locale) => {
    const actionUrl = 'https://app.church.test/dashboard?section=assignments';
    const email = prepareEmail({
      payload: {
        kind: 'schedule.published',
        ...member,
        ministryName: 'Louvor',
        cycleName: 'Dezembro 2026',
        churchTimezone: 'America/Sao_Paulo',
        shifts: [
          {
            eventTitle: 'Vigília <Natal>',
            startsAt: '2026-12-25T02:30:00.000Z' as Instant,
            endsAt: '2026-12-25T04:00:00.000Z' as Instant,
            roleName: 'Violão & Voz',
            sectorName: '<Palco>',
          },
          {
            eventTitle: 'Culto',
            startsAt: '2026-12-26T12:00:00.000Z' as Instant,
            endsAt: '2026-12-26T13:00:00.000Z' as Instant,
            roleName: 'Voz',
            sectorName: 'Coro',
          },
        ],
        actionUrl,
      },
      from,
      locale,
      appName,
    });
    const options = { locale };
    expect(email.request.subject).toBe(
      m.notification_schedule_published_title(
        { ministryName: 'Louvor' },
        options,
      ),
    );
    expect(email.request.text).toContain(
      m.notification_schedule_published_body(
        { cycleName: 'Dezembro 2026', ministryName: 'Louvor' },
        options,
      ),
    );
    expect(email.request.text).toContain(
      'Vigília <Natal> · Violão & Voz · <Palco>',
    );
    expect(email.request.text).toContain('Culto · Voz · Coro');
    expect(email.request.text).toContain('23:30–01:00');
    expect(email.request.text).toContain('09:00–10:00');
    expect(email.request.html).toContain(
      'Vigília &lt;Natal&gt; · Violão &amp; Voz · &lt;Palco&gt;',
    );
    expect(email.request.html).toContain(`href="${actionUrl}"`);
    expect(email.request.text).toContain(actionUrl);
    expect(email.request.text).toContain(
      m.email_schedule_published_action({}, options),
    );
    expect(email.request.from).toBe('"Igreja & <Graça>" <church@example.com>');
    expect(email.request.text).toContain(
      m.email_footer_membership({ churchName: member.churchName }, options),
    );
  });
});

describe('prepareEmail — Schedule updates', () => {
  it.each([
    'en',
    'pt-BR',
  ] as const)('renders frozen changes safely in %s, without a covered tag', (locale) => {
    const shift = {
      eventTitle: 'Vigília <Natal>',
      startsAt: '2026-12-25T02:30:00.000Z' as Instant,
      endsAt: '2026-12-25T04:00:00.000Z' as Instant,
      roleName: 'Violão & Voz',
      sectorName: '<Palco>',
    };
    // A row written before #1448 may still carry the tag; it is never read.
    const coveredBefore = { ...shift, swapRequestCovered: true };
    const email = prepareEmail({
      from,
      locale,
      appName,
      payload: {
        kind: 'schedule.updated',
        to: 'member@example.com',
        churchName: 'Church',
        churchLogoUrl: null,
        churchAccent: null,
        recipientFirstName: 'Ana',
        ministryName: 'Louvor',
        cycleName: 'Dezembro',
        churchTimezone: 'America/Sao_Paulo',
        actionUrl: 'https://app.church.test/my-schedule',
        changes: [
          { kind: 'added', assignment: shift },
          { kind: 'removed', assignment: coveredBefore },
          { kind: 'moved', before: shift, after: shift },
        ],
      },
    });
    const options = { locale };
    expect(email.request.subject).toBe(
      m.notification_schedule_updated_title(
        { ministryName: 'Louvor' },
        options,
      ),
    );
    expect(email.request.text).not.toContain(
      locale === 'en' ? '(covered)' : '(coberto)',
    );
    expect(email.request.text).toContain(
      'Vigília <Natal> · Violão & Voz · <Palco>',
    );
    expect(email.request.html).toContain(
      'Vigília &lt;Natal&gt; · Violão &amp; Voz · &lt;Palco&gt;',
    );
    expect(email.request.text).toContain('https://app.church.test/my-schedule');
    expect(email.request.text).toContain(
      m.email_footer_membership({ churchName: 'Church' }, options),
    );
    expect(email.request.from).toBe('"Church" <church@example.com>');
  });
});

describe('prepareEmail — Swap request cover notices', () => {
  const shift = {
    eventTitle: 'Culto <Domingo>',
    roleName: 'Violão',
    sectorName: 'Palco',
    startsAt: '2026-12-13T13:30:00.000Z' as Instant,
    endsAt: '2026-12-13T15:00:00.000Z' as Instant,
  };
  const member = {
    to: 'ana@example.com',
    churchName: 'Igreja & <Graça>',
    churchLogoUrl: null,
    churchAccent: null,
    recipientFirstName: 'Ana',
    ministryName: 'Louvor',
    churchTimezone: 'America/Sao_Paulo',
    shift,
  };
  const myScheduleUrl = 'https://app.church.test/app/my-schedule';
  const assignmentUrl =
    'https://app.church.test/app/my-schedule/44444444-4444-4444-8444-444444444444';

  function render(payload: SchedulingEmailPayload, locale: 'en' | 'pt-BR') {
    return prepareEmail({ payload, from, locale, appName }).request;
  }

  it.each([
    {
      locale: 'pt-BR',
      subject: 'Seu pedido de troca foi atendido',
      body: 'Lídia tirou você de: dom 13 dez · 10:30–12:00 · Culto <Domingo> · Violão · Palco',
      message: 'Mensagem: Obrigada por avisar',
      action: 'Ver minha escala',
    },
    {
      locale: 'en',
      subject: 'Your swap request was covered',
      body: 'Lídia took you off: Sun 13 Dec · 10:30–12:00 · Culto <Domingo> · Violão · Palco',
      message: 'Message: Obrigada por avisar',
      action: 'See my schedule',
    },
  ] as const)('tells the covered requester in $locale, with the message and My schedule', ({
    locale,
    subject,
    body,
    message,
    action,
  }) => {
    const covered = {
      ...member,
      kind: 'swap-request.covered',
      leaderName: 'Lídia',
      actionUrl: myScheduleUrl,
    } as const;
    const email = render(
      { ...covered, message: 'Obrigada por avisar' },
      locale,
    );

    expect(email.subject).toBe(subject);
    expect(email.text).toContain(body);
    expect(email.text).toContain(message);
    expect(email.text).toContain(`${action}: ${myScheduleUrl}`);
    expect(email.html).toContain(`<a href="${myScheduleUrl}"`);
    expect(email.html).toContain('Culto &lt;Domingo&gt;');
    expect(email.from).toBe('"Igreja & <Graça>" <church@example.com>');
    expect(render(covered, locale).text).not.toContain(message.split(':')[0]);
  });

  it.each([
    {
      locale: 'pt-BR',
      subject: 'Você vai substituir alguém · Louvor',
      shiftLine: 'dom 13 dez · 10:30–12:00 · Culto <Domingo> · Violão · Palco',
      message: 'Mensagem: Bem-vinda',
      action: 'Ver detalhes',
    },
    {
      locale: 'en',
      subject: 'You are stepping in for someone · Louvor',
      shiftLine: 'Sun 13 Dec · 10:30–12:00 · Culto <Domingo> · Violão · Palco',
      message: 'Message: Bem-vinda',
      action: 'See details',
    },
  ] as const)('tells the newly placed person in $locale, with the message and the Assignment', ({
    locale,
    subject,
    shiftLine,
    message,
    action,
  }) => {
    const placed = {
      ...member,
      kind: 'swap-request.placed',
      actionUrl: assignmentUrl,
    } as const;
    const email = render({ ...placed, message: 'Bem-vinda' }, locale);

    expect(email.subject).toBe(subject);
    expect(email.text).toContain(shiftLine);
    expect(email.text).toContain(message);
    expect(email.text).toContain(`${action}: ${assignmentUrl}`);
    expect(email.html).toContain(`<a href="${assignmentUrl}"`);
    expect(render(placed, locale).text).not.toContain(message.split(':')[0]);
  });
});
