import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  billingEmailTemplates,
  billingRange,
} from '@/modules/billing/infrastructure/services/billing-email-templates';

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
