import { m } from '@church/i18n/messages';
import type { Instant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import type {
  ChainedInvitationEmail,
  ChurchBootstrapInvitationEmail,
  CoreEmailPayload,
  EmailDuration,
  MinistryInvitationEmail,
  MinistryLeaderLevelChangedEmail,
  OwnershipTransferCancelledEmail,
  OwnershipTransferStartedEmail,
  TransferDigestEmail,
  TransferMinistryDigestEmail,
} from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { PrepareEmailFromInput } from '@/modules/core/domain/contracts/infrastructure/email-templates';
import { escapeHtml } from '@/modules/core/infrastructure/services/email-layout';
import { prepareEmail as prepareFromTemplates } from '@/modules/core/infrastructure/services/email-templates';

const prepareEmail = (
  input: Omit<PrepareEmailFromInput<CoreEmailPayload>, 'templates'>,
) => prepareFromTemplates({ ...input, templates: emailTemplates });

const memberInvitation: MinistryInvitationEmail = {
  kind: 'invitation.ministry',
  to: 'member@example.com',
  churchName: 'Grace & <Truth>',
  churchLogoUrl: null,
  churchAccent: null,
  inviterName: 'Ana "<Admin>"',
  ministryName: '<b>Worship</b>',
  ministryAccessLevel: 'volunteer',
  roleNames: ['Vocalist <i>lead</i>'],
  // 02:30 UTC is the previous evening on São Paulo's wall clock.
  expiresAt: '2026-12-01T02:30:00.000Z' as Instant,
  churchTimezone: 'America/Sao_Paulo',
  redemptionUrl: 'https://app.church.test/invitations/ministry/abc',
  recipientFirstName: 'Maria',
};

const appName = 'Igreja App';

const ptBR = { locale: 'pt-BR' } as const;
const from = 'church@example.com';

function prepare(
  payload: ChainedInvitationEmail | ChurchBootstrapInvitationEmail,
) {
  return prepareEmail({ payload, from, locale: 'pt-BR', appName });
}

describe('prepareEmail — T1 paired Ministry invitations', () => {
  const { recipientFirstName: _name, ...chainedFacts } = memberInvitation;
  const chained: ChainedInvitationEmail = {
    ...chainedFacts,
    kind: 'invitation.chained',
    ministryAccessLevel: 'volunteer',
    inviterName: 'Ana <Pastor>',
  };
  const leader: ChainedInvitationEmail = {
    ...chained,
    ministryAccessLevel: 'leader',
  };

  it('names inviter, Ministry and lead intent with Roles, expiry in the Church Timezone and one Accept button', () => {
    const email = prepare(leader);
    const { subject, html, text } = email.request;

    expect(email.locale).toBe('pt-BR');
    expect(subject).toBe(
      m.email_invitation_lead_title({ ministryName: '<b>Worship</b>' }, ptBR),
    );
    const body = m.email_invitation_lead_body_inviter(
      {
        inviterName: 'Ana <Pastor>',
        ministryName: '<b>Worship</b>',
        churchName: 'Grace & <Truth>',
      },
      ptBR,
    );
    const roles = m.email_invitation_roles(
      { roles: 'Vocalist <i>lead</i>' },
      ptBR,
    );
    const expires = m.email_invitation_expires(
      { expiresAt: '30/11/2026 23:30' },
      ptBR,
    );
    for (const line of [body, roles, expires, leader.redemptionUrl]) {
      expect(text).toContain(line);
    }
    expect(text).toContain(m.email_invitation_accept({}, ptBR));
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain(`href="${leader.redemptionUrl}"`);
  });

  it('uses serve wording with the inviter and omits empty Roles', () => {
    const email = prepare({ ...chained, roleNames: [] });
    const { text } = email.request;

    expect(text).toContain(
      m.email_invitation_serve_body_inviter(
        {
          inviterName: 'Ana <Pastor>',
          churchName: 'Grace & <Truth>',
          ministryName: '<b>Worship</b>',
        },
        ptBR,
      ),
    );
    expect(text).not.toContain(m.email_invitation_roles({ roles: '' }, ptBR));
  });

  it('uses the neutral greeting, the Church From and the invitation-to-address footer', () => {
    const { request } = prepare(chained);

    expect(request.from).toBe('"Grace & <Truth>" <church@example.com>');
    expect(request.text).toContain(m.email_greeting_transactional({}, ptBR));
    expect(request.text).toContain(
      m.email_footer_invitation(
        { email: 'member@example.com', churchName: 'Grace & <Truth>' },
        ptBR,
      ),
    );
  });

  it('keeps hostile names text in HTML and readable in text', () => {
    const { html, text } = prepare(chained).request;

    expect(html).toContain('&lt;b&gt;Worship&lt;/b&gt;');
    expect(html).toContain('Grace &amp; &lt;Truth&gt;');
    expect(html).toContain('Vocalist &lt;i&gt;lead&lt;/i&gt;');
    expect(html).not.toContain('<b>Worship</b>');
    expect(text).toContain('<b>Worship</b>');
  });
});

describe('prepareEmail — T1 ChurchAdmin invitation', () => {
  const bootstrap: ChurchBootstrapInvitationEmail = {
    kind: 'invitation.church-bootstrap',
    to: 'admin@example.com',
    churchName: 'Grace Church',
    churchLogoUrl: null,
    churchAccent: null,
    expiresAt: '2026-12-01T02:30:00.000Z' as Instant,
    churchTimezone: 'America/Sao_Paulo',
    redemptionUrl: 'https://app.church.test/invitations/church/xyz',
  };

  it('renders admin wording with expiry and one Accept button', () => {
    const { subject, text, html } = prepare(bootstrap).request;

    expect(subject).toBe(
      m.email_invitation_admin_title({ churchName: 'Grace Church' }, ptBR),
    );
    expect(text).toContain(
      m.email_invitation_admin_body({ churchName: 'Grace Church' }, ptBR),
    );
    expect(text).toContain(
      m.email_invitation_expires({ expiresAt: '30/11/2026 23:30' }, ptBR),
    );
    expect(text).toContain(bootstrap.redemptionUrl);
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it('names the Church with its bairro and city when the payload carries them, and not otherwise', () => {
    const place = m.email_invitation_church_place(
      { churchName: 'Grace Church', locality: 'Centro, Campinas/SP' },
      ptBR,
    );

    const { text } = prepare({
      ...bootstrap,
      churchLocality: 'Centro, Campinas/SP',
    }).request;

    expect(text).toContain(place);
    expect(prepare(bootstrap).request.text).not.toContain('Campinas');
  });

  it('lists every retained Ministry offer of an upgraded pair in the same email, escaped', () => {
    const { text, html } = prepare({
      ...bootstrap,
      ministryOffers: [
        {
          ministryName: 'Louvor & <Artes>',
          ministryAccessLevel: 'volunteer',
          roleNames: ['Vocal', 'Bateria'],
          inviterName: 'Ana',
        },
        {
          ministryName: 'Kids',
          ministryAccessLevel: 'leader',
          roleNames: [],
          inviterName: 'Bruno',
        },
      ],
    }).request;
    const input = { churchName: 'Grace Church' };

    expect(text).toContain(m.email_invitation_admin_body(input, ptBR));
    expect(text).toContain(
      `${m.email_invitation_serve_body_inviter(
        { ...input, ministryName: 'Louvor & <Artes>', inviterName: 'Ana' },
        ptBR,
      )} ${m.email_invitation_roles({ roles: 'Vocal, Bateria' }, ptBR)}`,
    );
    expect(text).toContain(
      m.email_invitation_lead_body_inviter(
        { ...input, ministryName: 'Kids', inviterName: 'Bruno' },
        ptBR,
      ),
    );
    expect(html).toContain('Louvor &amp; &lt;Artes&gt;');
    expect(html).not.toContain('<Artes>');
    expect(html.match(/<a /g)).toHaveLength(1);
  });
});

describe('prepareEmail — member Ministry Invitation (N1)', () => {
  const prepare = () =>
    prepareEmail({
      payload: memberInvitation,
      from: 'Church <church@example.com>',
      locale: 'pt-BR',
      appName,
    });

  it('names the Church with its bairro and city when the payload carries them, and not otherwise', () => {
    const place = m.email_invitation_church_place(
      {
        churchName: memberInvitation.churchName,
        locality: 'Centro, Campinas/SP',
      },
      ptBR,
    );
    const withPlace = prepareEmail({
      payload: { ...memberInvitation, churchLocality: 'Centro, Campinas/SP' },
      from: 'Church <church@example.com>',
      locale: 'pt-BR',
      appName,
    });

    expect(withPlace.request.text).toContain(place);
    expect(prepare().request.text).not.toContain('Campinas');
  });

  it("renders T1's inviter-led serve offer in the Church Timezone with See invitation and the raw URL", () => {
    const { locale, request } = prepare();
    const offer = {
      churchName: 'Grace & <Truth>',
      churchLogoUrl: null,
      churchAccent: null,
      ministryName: '<b>Worship</b>',
      inviterName: 'Ana "<Admin>"',
    };
    const title = m.email_invitation_serve_title(offer, ptBR);

    expect(locale).toBe('pt-BR');
    expect(request.subject).toBe(title);
    expect(request.text).toContain(
      m.email_greeting_notification({ firstName: 'Maria' }, ptBR),
    );
    expect(request.text).toContain(
      m.email_invitation_serve_body_inviter(offer, ptBR),
    );
    expect(request.text).toContain(
      m.email_invitation_roles({ roles: 'Vocalist <i>lead</i>' }, ptBR),
    );
    expect(request.text).toContain(
      m.email_invitation_expires({ expiresAt: '30/11/2026 23:30' }, ptBR),
    );
    expect(request.text).toContain(
      `${m.notification_ministry_invitation_action({}, ptBR)}: ${memberInvitation.redemptionUrl}`,
    );
    expect(request.text).toContain(
      m.email_footer_membership({ churchName: 'Grace & <Truth>' }, ptBR),
    );
    expect(request.html).toContain(
      `<a href="${memberInvitation.redemptionUrl}"`,
    );
    expect(request.html.match(/<a /g)).toHaveLength(1);
    expect(request.from).toBe('"Grace & <Truth>" <church@example.com>');
  });

  it('names a sender who deleted their account as Conta excluída, in the locale', () => {
    const payload = { ...memberInvitation, inviterName: null };
    const offer = {
      churchName: 'Grace & <Truth>',
      ministryName: '<b>Worship</b>',
    };
    const pt = prepareEmail({ payload, from, locale: 'pt-BR', appName });
    const en = prepareEmail({ payload, from, locale: 'en', appName });

    expect(pt.request.text).toContain(
      m.email_invitation_serve_body_inviter(
        { ...offer, inviterName: 'Conta excluída' },
        ptBR,
      ),
    );
    expect(en.request.text).toContain(
      m.email_invitation_serve_body_inviter(
        { ...offer, inviterName: 'Deleted account' },
        { locale: 'en' },
      ),
    );
  });

  it('escapes interpolated facts once so they never become markup', () => {
    const { html } = prepare().request;

    expect(html).toContain('Ana &quot;&lt;Admin&gt;&quot;');
    expect(html).toContain('&lt;b&gt;Worship&lt;/b&gt;');
    expect(html).toContain('Grace &amp; &lt;Truth&gt;');
    expect(html).toContain('Vocalist &lt;i&gt;lead&lt;/i&gt;');
    expect(html).toContain('Ana &quot;&lt;Admin&gt;&quot;');
    expect(html).not.toContain('<b>Worship</b>');
    expect(html).not.toContain('&amp;amp;');
  });

  it('offers a zero-Role leader the lead wording without a Roles line', () => {
    const { subject, text } = prepareEmail({
      payload: {
        ...memberInvitation,
        ministryAccessLevel: 'leader',
        roleNames: [],
      },
      from,
      locale: 'pt-BR',
      appName,
    }).request;
    const offer = {
      churchName: 'Grace & <Truth>',
      churchLogoUrl: null,
      churchAccent: null,
      ministryName: '<b>Worship</b>',
      inviterName: 'Ana "<Admin>"',
    };

    expect(subject).toBe(m.email_invitation_lead_title(offer, ptBR));
    expect(text).toContain(m.email_invitation_lead_body_inviter(offer, ptBR));
    expect(text).not.toContain(m.email_invitation_roles({ roles: '' }, ptBR));
  });

  it('falls back to the neutral greeting without a first name', () => {
    const { text } = prepareEmail({
      payload: { ...memberInvitation, recipientFirstName: '' },
      from: 'church@example.com',
      locale: 'pt-BR',
      appName,
    }).request;

    expect(
      text?.startsWith(
        `${memberInvitation.churchName}\n\n${m.email_greeting_transactional({}, ptBR)}`,
      ),
    ).toBe(true);
  });
});

describe('prepareEmail — leader level changed', () => {
  const toLeader: MinistryLeaderLevelChangedEmail = {
    kind: 'ministry.leader-level-changed',
    to: 'member@example.com',
    churchName: 'Igreja',
    churchLogoUrl: null,
    churchAccent: null,
    recipientFirstName: 'Maria',
    ministryName: 'Louvor',
    ministryAccessLevel: 'leader',
    actionUrl: 'https://app.church.test/app',
  };
  const SCHEDULES = {
    'pt-BR': 'Você agora cuida das escalas e das pessoas deste ministério.',
    en: 'You now look after the schedules and people of this Ministry.',
  };
  const PEOPLE_ONLY = {
    'pt-BR': 'Você agora cuida das pessoas deste ministério.',
    en: 'You now look after the people of this Ministry.',
  };
  const VOLUNTEER = {
    'pt-BR': 'Você continua servindo, mas não cuida mais do ministério.',
    en: 'You still serve, but you no longer look after the Ministry.',
  };

  it.each(
    (['pt-BR', 'en'] as const).flatMap((locale) => [
      { locale, told: 'a new leader', stored: {}, says: SCHEDULES },
      {
        locale,
        told: 'a new leader while Scheduling was off',
        stored: { peopleOnly: true },
        says: PEOPLE_ONLY,
      },
      {
        locale,
        told: 'a new volunteer',
        stored: { ministryAccessLevel: 'volunteer' as const },
        says: VOLUNTEER,
      },
    ]),
  )('tells $told in $locale', ({ locale, stored, says }) => {
    const { request } = prepareEmail({
      payload: { ...toLeader, ...stored },
      from,
      locale,
      appName,
    });
    const said = [SCHEDULES, PEOPLE_ONLY, VOLUNTEER].filter((text) =>
      request.text.includes(text[locale]),
    );
    expect(said).toEqual([says]);
    expect(request.html).toContain(says[locale]);
  });
});

describe('prepareEmail — where a level change leads', () => {
  it.each([
    ['pt-BR', 'leader', 'Abrir o ministério'],
    ['en', 'leader', 'Open the ministry'],
    ['pt-BR', 'volunteer', 'Ir para o início'],
    ['en', 'volunteer', 'Go to Home'],
  ] as const)('labels the button in %s for a %s', (locale, level, label) => {
    const { request } = prepareEmail({
      payload: {
        kind: 'ministry.leader-level-changed',
        to: 'member@example.com',
        churchName: 'Igreja',
        churchLogoUrl: null,
        churchAccent: null,
        recipientFirstName: 'Maria',
        ministryName: 'Louvor',
        ministryAccessLevel: level,
        actionUrl: 'https://app.church.test/app',
      },
      from,
      locale,
      appName,
    });

    expect(request.text).toContain(`${label}: https://app.church.test/app`);
  });
});

describe('prepareEmail — Volunteer Transfer digests (N11–12)', () => {
  const ptBR = { locale: 'pt-BR' } as const;
  const churchName = 'Grace & <Truth>';
  const ministryName = '<b>Hospitality</b>';
  const volunteerName = 'Ana & <Bia>';
  const actionUrl = 'https://app.church.test/schedules';
  const digest: TransferMinistryDigestEmail = {
    kind: 'transfer.ministry-digest',
    to: ['leader@example.com'],
    churchName,
    churchLogoUrl: null,
    churchAccent: null,
    churchTimezone: 'America/Sao_Paulo',
    recipientFirstName: 'Léo',
    ministryName,
    volunteerName,
    actionUrl,
    withdrawnAssignments: [
      {
        // 02:30 UTC on the 7th is 23:30 on the 6th on São Paulo's wall clock.
        startsAt: '2026-12-07T02:30:00.000Z' as Instant,
        endsAt: '2026-12-07T03:30:00.000Z' as Instant,
        eventTitle: 'Culto <Domingo>',
        roleName: 'Recepção',
        sectorName: 'Porta "principal"',
      },
    ],
  };
  const shiftLine =
    'dom 6 dez · 23:30–00:30 · Culto <Domingo> · Recepção · Porta "principal"';
  const prepare = (payload: TransferDigestEmail = digest) =>
    prepareEmail({
      payload,
      from: 'Church <hi@church.test>',
      locale: 'pt-BR',
      appName,
    });

  it('says nothing of shifts, and links to none, when nothing was said of them at queue time', () => {
    const { request } = prepare({
      ...digest,
      withdrawnAssignments: undefined,
    });

    expect(request.text).toContain('Mudou para outra igreja.');
    for (const body of [request.text, request.html]) {
      expect(body).not.toMatch(/turno|escala/i);
      expect(body).not.toContain(actionUrl);
    }
  });

  it('lists each actual Shift line in the Church Timezone, with the See schedules action and membership footer', () => {
    const { locale, request } = prepare();
    const subject = m.email_transfer_digest_subject(
      { volunteerName, ministryName },
      ptBR,
    );

    expect(locale).toBe('pt-BR');
    expect(request.to).toEqual(['leader@example.com']);
    expect(request.from).toBe('"Grace & <Truth>" <hi@church.test>');
    expect(request.subject).toBe(subject);
    expect(request.text).toBe(
      [
        churchName,
        m.email_greeting_notification({ firstName: 'Léo' }, ptBR),
        subject,
        m.email_transfer_digest_body({}, ptBR),
        `- ${shiftLine}`,
        `${m.email_transfer_digest_action({}, ptBR)}: ${actionUrl}`,
        `--\n${m.email_footer_membership({ churchName }, ptBR)}`,
        m.email_layout_credit({ appName }, ptBR),
      ].join('\n\n'),
    );
    expect(request.html).toContain(
      'dom 6 dez · 23:30–00:30 · Culto &lt;Domingo&gt; · Recepção · Porta &quot;principal&quot;</td>',
    );
    expect(request.html).toContain(`<a href="${actionUrl}"`);
    expect(request.html).not.toContain('<b>Hospitality</b>');
    for (const body of [request.text, request.html]) {
      expect(body).not.toContain('America/Sao_Paulo');
    }
    expect(request.html).not.toContain('&amp;amp;');
  });

  it('says explicitly when no Shifts were withdrawn, and the leaderless variant explains the missing leader', () => {
    const { request } = prepare({
      ...digest,
      kind: 'transfer.leaderless-ministry',
      withdrawnAssignments: [],
    });

    expect(request.subject).toBe(
      m.email_transfer_digest_subject({ volunteerName, ministryName }, ptBR),
    );
    expect(request.text).toContain(
      m.email_transfer_digest_no_assignments({}, ptBR),
    );
    expect(request.text).toContain(
      m.email_transfer_leaderless_body({ ministryName }, ptBR),
    );
    expect(request.html).toContain(
      escapeHtml(m.email_transfer_leaderless_body({ ministryName }, ptBR)),
    );
    expect(request.text).not.toContain(m.email_transfer_digest_body({}, ptBR));
    expect(request.html).not.toContain('<li>');
  });

  it('keeps the ordinary digest free of the leaderless explanation', () => {
    const { request } = prepare();

    expect(request.text).not.toContain(
      m.email_transfer_leaderless_body({ ministryName }, ptBR),
    );
  });
});

describe('prepareEmail — Ownership Transfer, to the Owner who asked (#1544)', () => {
  const actionUrl = 'https://app.church.test/app/people/member-pedro/access';
  const started: OwnershipTransferStartedEmail = {
    kind: 'ownership-transfer.started',
    to: ['olga@example.com'],
    churchName: 'Igreja da Paz',
    churchLogoUrl: null,
    churchAccent: null,
    recipientFirstName: 'Olga',
    ownershipTransferId: '5f000000-0000-4000-8000-000000000001',
    requesterName: 'Olga Ramos',
    receiverName: 'Pedro Lima',
    receiverMemberId: 'member-pedro',
    // 12:00 UTC is 09:00 in São Paulo.
    effectiveAt: '2026-12-21T12:00:00.000Z' as Instant,
    churchTimezone: 'America/Sao_Paulo',
    actionUrl,
  };
  const prepareIn = (
    payload: CoreEmailPayload,
    locale: 'pt-BR' | 'en' = 'pt-BR',
  ) =>
    prepareEmail({ payload, from: 'Church <hi@church.test>', locale, appName })
      .request;

  it('says who, when in the Church time, how to cancel and what to do if it was not them', () => {
    const request = prepareIn(started);

    expect(request.to).toEqual(['olga@example.com']);
    expect(request.subject).toBe(
      'Você pediu para passar a igreja para Pedro Lima',
    );
    expect(request.text).toBe(
      [
        'Igreja da Paz',
        'Olá, Olga!',
        'Você pediu para passar a igreja para Pedro Lima',
        'Pedro Lima passa a ser Responsável em 21/12/2026 09:00, no horário da igreja. Você continua como Administrador.',
        'Para cancelar antes disso, abra a aba Acesso de Pedro Lima e toque em Cancelar.',
        'Não foi você? Troque sua senha agora, em "Esqueceu a senha?" na tela de entrada, e depois cancele a passagem.',
        `Abrir Acesso: ${actionUrl}`,
        '--\nVocê recebeu este e-mail porque é membro de Igreja da Paz.',
        m.email_layout_credit({ appName }, ptBR),
      ].join('\n\n'),
    );
  });

  it('reads in English', () => {
    const request = prepareIn(started, 'en');

    expect(request.subject).toBe('You asked to hand the church to Pedro Lima');
    expect(request.text).toContain(
      'Pedro Lima becomes Owner on 21/12/2026 09:00, church time. You stay on as an Admin.',
    );
    expect(request.text).toContain(
      "To cancel before then, open Pedro Lima's Access tab and tap Cancel.",
    );
  });

  it('took effect: the Owner who asked is an Administrador now', () => {
    const request = prepareIn({
      ...started,
      kind: 'ownership-transfer.completed',
    });

    expect(request.subject).toBe('Pedro Lima agora é Responsável pela igreja');
    expect(request.text).toContain(
      'Você continua na igreja como Administrador.',
    );
  });

  it.each([
    [{ cancelReason: 'by_owner' }, 'Você cancelou a passagem.'],
    [
      { cancelReason: 'by_owner', cancelledByName: 'Ana Souza' },
      'Ana Souza cancelou a passagem.',
    ],
    [
      { cancelReason: 'owner_changed' },
      'Foi cancelada porque você não é mais Responsável.',
    ],
    [
      { cancelReason: 'receiver_left' },
      'Foi cancelada porque Pedro Lima saiu da igreja.',
    ],
  ] as const)('cancelled says why (%o)', (why, line) => {
    const cancelled: OwnershipTransferCancelledEmail = {
      ...started,
      kind: 'ownership-transfer.cancelled',
      ...why,
    };
    const request = prepareIn(cancelled);

    expect(request.subject).toBe(
      'Passagem da igreja para Pedro Lima cancelada',
    );
    expect(request.text).toContain(line);
  });

  it.each([
    ['pt-BR', 'Abrir Pessoas'],
    ['en', 'Open People'],
  ] as const)('with the receiver gone, the button says it opens the People list (%s)', (locale, label) => {
    const peopleUrl = 'https://app.church.test/app/people';
    const request = prepareIn(
      {
        ...started,
        kind: 'ownership-transfer.cancelled',
        cancelReason: 'receiver_left',
        receiverMemberId: null,
        actionUrl: peopleUrl,
      },
      locale,
    );

    expect(request.text).toContain(`\n${label}: ${peopleUrl}\n`);
    expect(request.html).toContain(`>${label}</a>`);
  });
});

describe('prepareEmail — verification code (T2)', () => {
  const churchName = `Grace & "Truth" <Church>`;
  const prepare = () =>
    prepareEmail({
      payload: {
        kind: 'invitation.verification-code',
        to: 'invitee@example.com',
        churchName,
        churchLogoUrl: null,
        churchAccent: null,
        code: '042137',
        codeLifetime: { minutes: 10 },
      },
      from: 'Church <hi@church.test>',
      locale: 'pt-BR',
      appName,
    });

  it('puts the code in the subject and both bodies, with the policy lifetime and invitation footer', () => {
    const { locale, request } = prepare();
    const duration = m.email_duration_minutes_other({ count: 10 }, ptBR);

    expect(locale).toBe('pt-BR');
    expect(request.subject).toBe(
      m.email_verification_code_subject({ code: '042137', churchName }, ptBR),
    );
    expect(request.text).toBe(
      [
        churchName,
        m.email_greeting_transactional({}, ptBR),
        m.email_verification_code_heading({ code: '042137' }, ptBR),
        m.email_verification_code_body({ churchName }, ptBR),
        m.email_verification_code_expires({ duration }, ptBR),
        `--\n${m.email_footer_invitation({ email: 'invitee@example.com', churchName }, ptBR)}`,
        m.email_layout_credit({ appName }, ptBR),
      ].join('\n\n'),
    );
    expect(request.html).toContain(
      m.email_verification_code_heading({ code: '042137' }, ptBR),
    );
    expect(request.html).toContain(
      m.email_verification_code_expires({ duration }, ptBR),
    );
  });

  it('escapes the Church name exactly once in HTML and keeps it readable in subject and text', () => {
    const { request } = prepare();
    const escaped = 'Grace &amp; &quot;Truth&quot; &lt;Church&gt;';

    expect(request.html).toContain(escaped);
    expect(request.html).not.toContain(churchName);
    expect(request.html).not.toContain('&amp;amp;');
    expect(request.subject).toContain(churchName);
    expect(request.text).toContain(churchName);
  });

  it('has no button or link, and sends as the Church from the configured mailbox', () => {
    const { request } = prepare();

    expect(request.html).not.toContain('<a ');
    expect(request.text).not.toContain('http');
    expect(request.from).toBe(
      '"Grace & \\"Truth\\" <Church>" <hi@church.test>',
    );
  });
});

describe('prepareEmail — password reset (T3)', () => {
  const ptBR = { locale: 'pt-BR' } as const;
  const appName = 'Igreja <Fé> & "Paz"';
  const resetUrl = 'https://app.church.test/reset?token=a&b=1';
  const prepare = () =>
    prepareEmail({
      payload: {
        kind: 'auth.password-reset',
        to: 'o"neil@example.com',
        resetUrl,
        linkLifetime: { minutes: 60 },
      },
      from: 'Church <hi@church.test>',
      locale: 'pt-BR',
      appName,
    });

  it('renders equivalent text and HTML with facts, ignore line, duration, action and reason footer', () => {
    const { locale, request } = prepare();
    const email = 'o"neil@example.com';
    const duration = m.email_duration_minutes_other({ count: 60 }, ptBR);
    const action = m.email_password_reset_action({}, ptBR);

    expect(locale).toBe('pt-BR');
    expect(request.subject).toBe(
      m.email_password_reset_subject({ appName }, ptBR),
    );
    const facts = [
      m.email_password_reset_body({ email }, ptBR),
      m.email_password_reset_ignore({}, ptBR),
      m.email_password_reset_expires({ duration }, ptBR),
    ];
    const footer = m.email_footer_password_reset({ email, appName }, ptBR);
    for (const fact of facts) expect(request.text).toContain(fact);
    expect(request.text).toContain(action);
    expect(request.text).toContain(resetUrl);
    expect(request.text).toContain(footer);
    expect(request.html).toContain(escapeHtml(facts[2] as string));
    expect(request.html).toContain(escapeHtml(action));
    expect(request.html).toContain(escapeHtml(footer));
  });

  it('escapes the address, app name and URL once in HTML and is church-less', () => {
    const { request, payload } = prepare();

    expect(request.html).toContain('o&quot;neil@example.com');
    expect(request.html).toContain(
      'href="https://app.church.test/reset?token=a&amp;b=1"',
    );
    expect(request.html).not.toContain('&amp;amp;');
    expect(request.html).not.toContain(appName);
    expect(request.subject).toContain(appName);
    expect(payload).not.toHaveProperty('churchName');
  });

  it('sends as the app from the configured mailbox, with no reply-to', () => {
    const { request } = prepare();

    expect(request.from).toBe('"Igreja <Fé> & \\"Paz\\"" <hi@church.test>');
    expect(request).not.toHaveProperty('replyTo');
  });
});

describe('prepareEmail — account deleted', () => {
  const ptBR = { locale: 'pt-BR' } as const;
  const appName = 'Church';
  const prepare = () =>
    prepareEmail({
      payload: {
        kind: 'auth.account-deleted',
        to: 'gone@example.com',
        privacyEmail: 'privacidade@church.test',
      },
      from: 'Church <hi@church.test>',
      locale: 'pt-BR',
      appName,
    });

  it('says the account is gone, what stays, and where to write about the data', () => {
    const { request } = prepare();
    const email = 'gone@example.com';

    expect(request.subject).toBe(
      m.email_account_deleted_subject({ appName }, ptBR),
    );
    for (const fact of [
      m.email_account_deleted_body({ email }, ptBR),
      m.email_account_deleted_kept({}, ptBR),
      m.email_account_deleted_privacy(
        { privacyEmail: 'privacidade@church.test' },
        ptBR,
      ),
      m.email_footer_account_deleted({ email, appName }, ptBR),
    ]) {
      expect(request.text).toContain(fact);
    }
  });
});

describe('prepareEmail — typed email durations', () => {
  interface ResetLifetimeInput {
    linkLifetime: EmailDuration;
    locale: 'en' | 'pt-BR';
  }
  const resetLifetime = ({ linkLifetime, locale }: ResetLifetimeInput) =>
    prepareEmail({
      payload: {
        kind: 'auth.password-reset',
        to: 'user@example.com',
        resetUrl: 'https://app.church.test/reset-password?token=t',
        linkLifetime,
      },
      from: 'Church <hi@church.test>',
      locale,
      appName: 'Church',
    }).request.text;

  it.each([
    [{ hours: 1 }, 'en', 'This link expires in 1 hour.'],
    [{ hours: 1 }, 'pt-BR', 'Este link expira em 1 hora.'],
    [{ hours: 2 }, 'en', 'This link expires in 2 hours.'],
    [{ hours: 2 }, 'pt-BR', 'Este link expira em 2 horas.'],
    [{ days: 1 }, 'en', 'This link expires in 1 day.'],
    [{ days: 3 }, 'pt-BR', 'Este link expira em 3 dias.'],
    [{ minutes: 1 }, 'pt-BR', 'Este link expira em 1 minuto.'],
    [{ minutes: 10 }, 'en', 'This link expires in 10 minutes.'],
  ] as const)('renders %j in %s', (duration, locale, sentence) => {
    expect(resetLifetime({ linkLifetime: duration, locale })).toContain(
      sentence,
    );
  });
});
