import { contrastOnWhite } from '@church/domain-rules/email-accent';
import { m } from '@church/i18n/messages';
import type { Instant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import type {
  CoreEmailPayload,
  MinistryInvitationEmail,
  PasswordResetEmail,
  TransferMinistryDigestEmail,
} from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type {
  PlatformBranding,
  PrepareEmailFromInput,
} from '@/modules/core/domain/contracts/infrastructure/email-templates';
import { escapeHtml } from '@/modules/core/infrastructure/services/email-layout';
import { formatShiftLine } from '@/modules/core/infrastructure/services/email-shift-line';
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

describe('formatShiftLine', () => {
  it('reads day, start–end, Event, Role and Sector in that order, in the Church Timezone with 24-hour time', () => {
    expect(
      formatShiftLine({
        startsAt: '2026-10-11T13:30:00.000Z' as Instant,
        endsAt: '2026-10-11T15:00:00.000Z' as Instant,
        eventTitle: 'Morning service',
        roleName: 'Usher',
        sectorName: 'Main door',
        churchTimezone: 'America/Sao_Paulo',
        locale: 'en',
      }),
    ).toBe('Sun 11 Oct · 10:30–12:00 · Morning service · Usher · Main door');
  });
});

describe('prepareEmail — Church sender display name', () => {
  it('flattens line breaks so a Church name never adds a header or recipient', () => {
    const { request } = prepareEmail({
      payload: {
        kind: 'invitation.verification-code',
        to: 'invitee@example.com',
        churchName: 'Grace\r\nBcc: victim@example.com',
        churchLogoUrl: null,
        churchAccent: null,
        code: '042137',
        codeLifetime: { minutes: 10 },
      },
      from: 'hi@church.test',
      locale: 'pt-BR',
      appName,
    });

    expect(request.from).toBe(
      '"Grace Bcc: victim@example.com" <hi@church.test>',
    );
  });
});

describe('prepareEmail — platform layout (Faixa)', () => {
  const ptBR = { locale: 'pt-BR' } as const;
  const platform = {
    logoUrl: 'https://app.church.test/logo.png',
    siteUrl: 'https://platform.test/',
  };
  const digest: TransferMinistryDigestEmail = {
    kind: 'transfer.ministry-digest',
    to: ['leader@example.com'],
    churchName: 'Grace',
    churchLogoUrl: null,
    churchAccent: null,
    churchTimezone: 'America/Sao_Paulo',
    recipientFirstName: 'Léo',
    ministryName: 'Hospitality',
    volunteerName: 'Ana',
    actionUrl: 'https://app.church.test/app/schedules',
    withdrawnAssignments: [
      {
        startsAt: '2026-12-07T02:30:00.000Z' as Instant,
        endsAt: '2026-12-07T03:30:00.000Z' as Instant,
        eventTitle: 'Culto',
        roleName: 'Recepção',
        sectorName: 'Porta',
      },
    ],
  };
  const reset: PasswordResetEmail = {
    kind: 'auth.password-reset',
    to: 'maria@example.com',
    resetUrl: 'https://app.church.test/reset?token=t',
    linkLifetime: { minutes: 60 },
  };
  const prepareWith = (
    payload: CoreEmailPayload,
    branding: PlatformBranding = platform,
  ) =>
    prepareEmail({
      payload,
      from: 'church@example.com',
      locale: 'pt-BR',
      appName: 'Igreja App',
      platform: branding,
    }).request;

  it('renders the band, heading, Detalhes panel, outlined button with the URL fallback and the preheader', () => {
    const { html } = prepareWith(digest);

    expect(html).toContain('color-scheme" content="light only"');
    expect(html).toContain('max-width:600px');
    expect(html).toContain('border-top:6px solid #1d4270');
    expect(html).toContain(m.email_layout_details({}, ptBR));
    expect(html).toContain('border:2px solid #1d4270');
    expect(html).toContain('border-radius:999px');
    expect(html.split(digest.actionUrl)).toHaveLength(3);
    const preheader = html.match(/display:none[^>]*>([^<]*)</)?.[1];
    expect(preheader).toBe(escapeHtml(m.email_transfer_digest_body({}, ptBR)));
  });

  it('shows the Church name alone without a logo, on the default accent', () => {
    const { html } = prepareWith(digest);

    expect(html).not.toContain('<img');
    expect(html).toContain('font-size:20px;font-weight:700');
    expect(html).toContain('>Grace</div>');
  });

  it('shows the Church logo with the name as alt text and the layout size bounds', () => {
    const logo = 'https://cdn.test/grace.png';
    const { html } = prepareWith({ ...digest, churchLogoUrl: logo });

    expect(html).toContain(
      `<img src="${logo}" alt="Grace" style="display:block;margin:0 auto 12px;border:0;max-height:56px;max-width:200px;border-radius:8px">`,
    );
    expect(html).not.toContain(platform.logoUrl);
  });

  it('draws the Church accent only as band tint, top rule and button border', () => {
    const { html } = prepareWith({ ...digest, churchAccent: '#1d4ed8' });

    expect(html).toContain('background:#e8edfb;border-top:6px solid #1d4ed8');
    expect(html).toContain('border:2px solid #1d4ed8');
    expect(html.match(/#1d4ed8/g)).toHaveLength(2);
    expect(html).not.toMatch(/color:#1d4ed8/);
  });

  it('darkens a very light accent so the rule and button border still show', () => {
    const { html } = prepareWith({ ...digest, churchAccent: '#fde68a' });
    const rule = html.match(/border-top:6px solid (#[0-9a-f]{6})/)?.[1];

    expect(rule).toBeDefined();
    expect(rule).not.toBe('#fde68a');
    expect(contrastOnWhite(rule ?? '')).toBeGreaterThanOrEqual(3);
    expect(html).toContain(`border:2px solid ${rule}`);
  });

  it('carries the Church identity on every Church kind', () => {
    const logo = 'https://cdn.test/grace.png';
    const church = { churchLogoUrl: logo, churchAccent: '#1d4ed8' };
    const payloads: CoreEmailPayload[] = [
      { ...digest, ...church },
      { ...digest, kind: 'transfer.leaderless-ministry', ...church },
      {
        kind: 'invitation.verification-code',
        to: 'a@example.com',
        churchName: 'Grace',
        code: '042137',
        codeLifetime: { minutes: 10 },
        ...church,
      },
      { ...memberInvitation, churchName: 'Grace', ...church },
    ];
    for (const payload of payloads) {
      const { html, text } = prepareWith(payload);
      expect(html).toContain(`alt="Grace"`);
      expect(html).toContain('border-top:6px solid #1d4ed8');
      expect(text?.startsWith('Grace\n\n')).toBe(true);
    }
  });

  it('links the credit when the platform site is set and prints it plain when not', () => {
    const credit = m.email_layout_credit({ appName: 'Igreja App' }, ptBR);
    const linked = prepareWith(digest);
    const plain = prepareWith(digest, { logoUrl: platform.logoUrl });

    expect(linked.html).toContain(`href="${platform.siteUrl}"`);
    expect(linked.text?.endsWith(`${credit}: ${platform.siteUrl}`)).toBe(true);
    expect(plain.html).toContain(credit);
    expect(plain.html).not.toContain('platform.test');
    expect(plain.text?.endsWith(credit)).toBe(true);
  });

  it('puts the sender name first, then content, action, footer and credit in the plain text', () => {
    const text = prepareWith(digest).text ?? '';
    const order = [
      digest.churchName,
      `${m.email_transfer_digest_action({}, ptBR)}: ${digest.actionUrl}`,
      '--\n',
      m.email_layout_credit({ appName: 'Igreja App' }, ptBR),
    ].map((part) => text.indexOf(part));

    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBe(0);
  });

  it('keeps the platform identity and never shows the credit on password reset', () => {
    const { html, text } = prepareWith(reset);

    expect(html).toContain(`alt="Igreja App"`);
    expect(html).toContain('border:2px solid #1d4270');
    expect(html).not.toContain('platform.test');
    expect(html).not.toContain(
      m.email_layout_credit({ appName: 'Igreja App' }, ptBR),
    );
    expect(text).not.toContain(
      m.email_layout_credit({ appName: 'Igreja App' }, ptBR),
    );
  });
});
