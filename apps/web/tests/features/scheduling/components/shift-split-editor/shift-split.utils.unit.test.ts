import { parseTimeOfDay } from '@lunalabs/time';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newSpanDraft } from '@/features/scheduling/components/shift-split-editor/shift-split.utils';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('newSpanDraft', () => {
  it('keys a new manual Shift where `crypto.randomUUID` does not exist', () => {
    // Plain HTTP off localhost (a phone on the LAN) is not a secure context:
    // the browser has `getRandomValues` but no `randomUUID`, and adding a
    // manual Shift crashed the whole Usual setup page.
    vi.stubGlobal('crypto', {
      getRandomValues: crypto.getRandomValues.bind(crypto),
    });
    const startTime = parseTimeOfDay({ value: '09:00' });
    const endTime = parseTimeOfDay({ value: '11:00' });

    const first = newSpanDraft({ startTime, endTime });
    const second = newSpanDraft({ startTime, endTime });

    expect(first.key).not.toBe('');
    expect(second.key).not.toBe(first.key);
    expect(first).toMatchObject({ label: '', startTime, endTime });
  });
});
