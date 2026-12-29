import { overwriteGetLocale } from '@church/i18n/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import {
  rangeBounds,
  rangeText,
  rangeValue,
} from '@/shared/billing/member-range-text';

afterEach(() => overwriteGetLocale(() => 'pt-BR'));

const FIRST = { from: 0, upTo: 150 };
const BETWEEN = { from: 501, upTo: 1500 };
const LAST = { from: 5001, upTo: null };

describe('a Member Range in words', () => {
  it('says the first, a middle and the last Range in Portuguese', () => {
    expect([FIRST, BETWEEN, LAST].map(rangeText)).toEqual([
      'faixa até 150 membros',
      'faixa de 501 a 1.500 membros',
      'faixa acima de 5.000 membros',
    ]);
    expect([FIRST, BETWEEN, LAST].map(rangeValue)).toEqual([
      'até 150 membros',
      '501 a 1.500 membros',
      'acima de 5.000 membros',
    ]);
    expect([FIRST, BETWEEN, LAST].map(rangeBounds)).toEqual([
      'até 150',
      '501 a 1.500',
      'acima de 5.000',
    ]);
  });

  it('says them in English', () => {
    overwriteGetLocale(() => 'en');
    expect([FIRST, BETWEEN, LAST].map(rangeText)).toEqual([
      'range up to 150 members',
      'range of 501 to 1,500 members',
      'range above 5,000 members',
    ]);
    expect([FIRST, BETWEEN, LAST].map(rangeValue)).toEqual([
      'up to 150 members',
      '501 to 1,500 members',
      'over 5,000 members',
    ]);
    expect([FIRST, BETWEEN, LAST].map(rangeBounds)).toEqual([
      'up to 150',
      '501 to 1,500',
      'over 5,000',
    ]);
  });
});
