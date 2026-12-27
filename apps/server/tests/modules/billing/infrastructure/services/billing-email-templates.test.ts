import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { BillingEmailPayload } from '@/modules/billing/domain/contracts/infrastructure/billing-email-sender';
import {
  billingEmailTemplates,
  billingRange,
} from '@/modules/billing/infrastructure/services/billing-email-templates';
import { prepareEmail } from '@/modules/core/infrastructure/services/email-templates';

const RANGES = [
  { from: 0, upTo: 150 },
  { from: 501, upTo: 1500 },
  { from: 5001, upTo: null },
];

describe('billingRange', () => {
  it.each([
    {
      locale: 'pt-BR' as const,
      texts: [
        'faixa até 150 membros',
        'faixa de 501 a 1.500 membros',
        'faixa acima de 5.000 membros',
      ],
    },
    {
      locale: 'en' as const,
      texts: [
        'range up to 150 members',
        'range of 501 to 1,500 members',
        'range above 5,000 members',
      ],
    },
  ])('says the first, a middle and the last Range in $locale', ({
    locale,
    texts,
  }) => {
    expect(RANGES.map((range) => billingRange({ range, locale }))).toEqual(
      texts,
    );
  });
});

describe('the payment confirmed email', () => {
  const PDF = 'https://fake-invoices.invalid/one.pdf';
  const contentOf = (
    locale: 'pt-BR' | 'en',
    invoice: 'ready' | 'later' | null,
  ) =>
    billingEmailTemplates['billing.payment-confirmed'].content({
      payload: {
        kind: 'billing.payment-confirmed',
        to: 'tesouraria@semente.test',
        churchName: 'Igreja Semente',
        toBillingEmail: true,
        recipientFirstName: 'Tesouraria',
        churchLogoUrl: null,
        churchAccent: null,
        amountCentavos: 9900,
        month: parseCalendarDay({ value: '2027-03-01' }),
        paidOn: parseCalendarDay({ value: '2027-03-05' }),
        invoice,
        actionUrl: invoice === 'ready' ? PDF : null,
      },
      locale,
      appName: 'Church',
    });

  it('has the button of a ready invoice', () => {
    expect(contentOf('pt-BR', 'ready')).toMatchObject({
      facts: [
        'Recebemos R$\u00a099,00, pagos em 05/03/2027.',
        'A nota fiscal está pronta.',
      ],
      action: { label: 'Abrir nota fiscal', url: PDF },
    });
    expect(contentOf('en', 'ready')).toMatchObject({
      facts: [expect.any(String), 'The nota fiscal is ready.'],
      action: { label: 'Open nota fiscal', url: PDF },
    });
  });

  it('says where a late one will appear, with no button', () => {
    const portuguese = contentOf('pt-BR', 'later');
    expect(portuguese.facts[1]).toBe(
      'A nota fiscal vai aparecer em Faturamento.',
    );
    expect(portuguese.action).toBeUndefined();
    expect(contentOf('en', 'later').facts[1]).toBe(
      'The nota fiscal will appear in Billing.',
    );
  });

  it('says nothing of an invoice that is not coming', () => {
    const { facts, action } = contentOf('pt-BR', null);
    expect(facts).toHaveLength(1);
    expect(action).toBeUndefined();
  });
});

const MODULES = 'https://app.church.test/app/modules';
const BILLING = 'https://app.church.test/app/billing';
const day = (value: string) => parseCalendarDay({ value });
const instant = (value: string) => parseInstant({ value });

const base = {
  to: 'olga@semente.test',
  churchName: 'Igreja Semente',
  churchLogoUrl: null,
  churchAccent: null,
  recipientFirstName: 'Olga',
};
const range = { from: 151, upTo: 300 };
const modules = [
  { module: 'scheduling', priceReais: 50, previousPriceReais: 40 },
];
const trial: BillingEmailPayload = {
  ...base,
  kind: 'billing.trial-ending',
  module: 'scheduling',
  lastDay: day('2026-12-31'),
  daysBefore: 7,
  priceReais: 50,
  actionUrl: MODULES,
};
const deletion: BillingEmailPayload = {
  ...base,
  kind: 'billing.module-data-deletion',
  module: 'scheduling',
  warning: 'first',
  deletionOn: day('2027-01-02'),
  hasOverdueBill: false,
  actionUrl: MODULES,
};
const terms: BillingEmailPayload = {
  ...base,
  kind: 'billing.terms-version',
  version: '2',
  // 02:00 UTC on 25/01 is still 24/01 in São Paulo.
  effectiveFrom: instant('2027-01-25T02:00:00.000Z'),
  churchTimezone: 'America/Sao_Paulo',
  moment: 'announced',
  actionUrl: MODULES,
};
const asking: BillingEmailPayload[] = [
  {
    ...base,
    kind: 'billing.courtesy-ending',
    until: day('2027-01-31'),
    firstBillOn: day('2027-02-01'),
    modules,
    hasBillingProfile: false,
    actionUrl: BILLING,
  },
  {
    ...base,
    kind: 'billing.pix-automatic-unavailable',
    dueOn: day('2027-01-10'),
    actionUrl: BILLING,
  },
  {
    ...base,
    kind: 'billing.price-change',
    module: 'scheduling',
    memberRange: range,
    priceReais: 50,
    previousPriceReais: 40,
    firstBillOn: day('2027-02-01'),
    actionUrl: BILLING,
  },
  {
    ...base,
    kind: 'billing.member-range-approaching',
    memberCount: 142,
    nextRange: range,
    modules,
    actionUrl: BILLING,
  },
  {
    ...base,
    kind: 'billing.member-range-crossed',
    memberCount: 162,
    memberRange: range,
    previousRange: { from: 0, upTo: 150 },
    modules,
    actionUrl: BILLING,
  },
];

const render = (payload: BillingEmailPayload, locale: 'pt-BR' | 'en') =>
  prepareEmail({
    payload,
    templates: [billingEmailTemplates],
    from: 'Church <hi@church.test>',
    locale,
    appName: 'Church',
  }).request;

describe('the buttons of the emails that ask for something', () => {
  const buttonLine = (payload: BillingEmailPayload, locale: 'pt-BR' | 'en') =>
    render(payload, locale)
      .text.split('\n')
      .find((line) => line.includes('https://'));

  it.each([
    ['pt-BR', 'Abrir Módulos', 'Abrir Faturamento'],
    ['en', 'Open Modules', 'Open Billing'],
  ] as const)('go to the page the text names (%s)', (locale, modulesLabel, billingLabel) => {
    for (const payload of [trial, deletion, terms]) {
      expect(buttonLine(payload, locale)).toBe(`${modulesLabel}: ${MODULES}`);
    }
    for (const payload of asking) {
      expect(buttonLine(payload, locale)).toBe(`${billingLabel}: ${BILLING}`);
    }
  });

  it('are absent for who may not open Módulos', () => {
    for (const payload of [trial, deletion]) {
      const without = { ...payload, actionUrl: null };
      expect(buttonLine(without, 'pt-BR')).toBeUndefined();
    }
  });
});

describe('the days an email names', () => {
  it('names the Terms by their day in the Church time zone, not the version', () => {
    expect(render(terms, 'pt-BR').subject).toBe(
      'Novos Termos de uso, de 24/01/2027',
    );
    const effective = { ...terms, moment: 'effective' as const };
    expect(render(effective, 'en').subject).toBe(
      'The Terms of Use of 24/01/2027 apply from today',
    );
  });

  it.each([
    [
      'pt-BR',
      'announced',
      'Eles valem a partir de 24/01/2027. Depois disso, para ligar um módulo pago, aceite-os em Módulos.',
    ],
    [
      'pt-BR',
      'effective',
      'Eles ainda não foram aceitos. Os módulos ligados continuam funcionando; para ligar um módulo pago, aceite-os em Módulos.',
    ],
    [
      'en',
      'announced',
      'They take effect on 24/01/2027. From then on, to turn on a paid Module, accept them in Modules.',
    ],
    [
      'en',
      'effective',
      "They haven't been accepted yet. Modules that are on keep working; to turn on a paid Module, accept them in Modules.",
    ],
  ] as const)('speaks of the Terms, not of a version (%s, %s)', (locale, moment, body) => {
    expect(render({ ...terms, moment }, locale).text).toContain(body);
  });

  it('says the day of the Lock and of the turn-off, with no hour', () => {
    // 02:00 UTC on 22/12 is 23:00 on 21/12 in São Paulo.
    const at = instant('2026-12-22T02:00:00.000Z');
    const church = {
      ...base,
      churchTimezone: 'America/Sao_Paulo',
      actionUrl: BILLING,
    };
    const locked: BillingEmailPayload = {
      ...church,
      kind: 'billing.lock-applied',
      lockedAt: at,
    };
    const turnedOff: BillingEmailPayload = {
      ...church,
      kind: 'billing.module-turned-off-automatically',
      module: 'scheduling',
      appliedAt: at,
      priceReais: null,
    };

    for (const payload of [locked, turnedOff]) {
      const { text } = render(payload, 'pt-BR');
      expect(text).toContain('21/12/2026');
      expect(text).not.toMatch(/\d{2}:\d{2}/);
    }
  });
});

describe('the Pix Automático emails', () => {
  const actionUrl = 'https://app.test/app/billing';
  const member = {
    to: 'olga@semente.test',
    churchName: 'Igreja Semente',
    recipientFirstName: 'Olga',
    churchLogoUrl: null,
    churchAccent: null,
    method: 'pix-automatic' as const,
    actionUrl,
  };

  it.each([
    { locale: 'pt-BR' as const, label: 'Abrir Faturamento' },
    { locale: 'en' as const, label: 'Open Billing' },
  ])('open Faturamento by a button in $locale', ({ locale, label }) => {
    const stopped = billingEmailTemplates[
      'billing.payment-method-stopped'
    ].content({
      payload: {
        ...member,
        kind: 'billing.payment-method-stopped',
        reason: 'revoked',
      },
      locale,
      appName: 'Church',
    });
    const onFile = billingEmailTemplates[
      'billing.payment-method-on-file'
    ].content({
      payload: { ...member, kind: 'billing.payment-method-on-file' },
      locale,
      appName: 'Church',
    });
    expect([stopped.action, onFile.action]).toEqual([
      { label, url: actionUrl },
      { label, url: actionUrl },
    ]);
  });
});
