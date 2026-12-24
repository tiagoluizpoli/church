import { describe, expect, it } from 'vitest';
import { billingRange } from '@/modules/billing/infrastructure/services/billing-email-templates';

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
