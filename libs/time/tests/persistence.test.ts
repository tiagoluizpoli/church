import { describe, expect, it } from 'vitest';
import { fromHttpDate } from '@/index';

describe('fromHttpDate', () => {
  it('reads an HTTP Date header as an Instant', () => {
    expect(fromHttpDate({ value: 'Sat, 05 Dec 2026 12:00:00 GMT' })).toBe(
      '2026-12-05T12:00:00.000Z',
    );
  });

  it('answers undefined for a missing or unreadable header', () => {
    expect(fromHttpDate({ value: undefined })).toBeUndefined();
    expect(fromHttpDate({ value: 'not a date' })).toBeUndefined();
  });
});
