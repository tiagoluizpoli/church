import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  fromPickerDate,
  parseCalendarDay,
  pickerLocale,
  toPickerDate,
} from '@/index';

const day = (value: string) => parseCalendarDay({ value });

describe('picker bridge', () => {
  it('hands a date widget a local-midnight Date for the CalendarDay', () => {
    const date = toPickerDate({ day: day('2027-01-04') });
    expect(date.getFullYear()).toBe(2027);
    expect(date.getMonth()).toBe(0);
    expect(date.getDate()).toBe(4);
    expect(date.getHours()).toBe(0);
  });

  it('reads the widget Date back as the same CalendarDay in any ambient zone', () => {
    for (const value of ['2027-01-04', '2028-02-29', '2027-12-31']) {
      expect(fromPickerDate({ date: toPickerDate({ day: day(value) }) })).toBe(
        value,
      );
    }
  });
});

describe('pickerLocale', () => {
  it('returns "Ago." for August in pt-BR (short month abbreviation)', () => {
    const result = pickerLocale({ locale: 'pt-BR' });
    const aug = new Date(Date.UTC(2027, 7, 1));
    expect(result.formatters.formatMonthDropdown(aug)).toBe('Ago.');
  });

  it('returns "Aug" for August in en', () => {
    const result = pickerLocale({ locale: 'en' });
    const aug = new Date(Date.UTC(2027, 7, 1));
    expect(result.formatters.formatMonthDropdown(aug)).toBe('Aug');
  });

  it('capitalizes a month that Intl lowercases', () => {
    const result = pickerLocale({ locale: 'pt-BR' });
    const jan = new Date(Date.UTC(2027, 0, 1));
    expect(result.formatters.formatMonthDropdown(jan)).toBe('Jan.');
  });

  it('returns the date-fns ptBR locale object for pt-BR', () => {
    const result = pickerLocale({ locale: 'pt-BR' });
    expect(result.locale.code).toBe('pt-BR');
  });

  it('returns the date-fns enUS locale object for en', () => {
    const result = pickerLocale({ locale: 'en' });
    expect(result.locale.code).toBe('en-US');
  });
});

describe('@lunalabs/time source', () => {
  // The `date-fns/locale` barrel loads every locale (~1.8s per test file).
  it('never imports the date-fns/locale barrel, in any form', () => {
    const src = new URL('../src/', import.meta.url);
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' });
    for (const file of files.filter((name) => /\.tsx?$/.test(name))) {
      expect(readFileSync(new URL(file, src), 'utf8'), file).not.toMatch(
        /['"]date-fns\/locale(\/index(\.js)?)?['"]/,
      );
    }
  });
});
