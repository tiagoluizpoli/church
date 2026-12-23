import { afterEach, describe, expect, it } from 'vitest';
import { clearAvailabilityDrafts } from '@/shared/utils/availability-draft-storage';

afterEach(() => {
  localStorage.clear();
});

describe('clearAvailabilityDrafts', () => {
  it("drops every user's availability draft and keeps everything else", () => {
    localStorage.setItem('availability-draft:u1:check-1', '["shift-1"]');
    localStorage.setItem('availability-draft:u2:check-2', '[]');
    localStorage.setItem('vite-ui-theme', 'dark');
    localStorage.setItem('availability-draft-other', 'kept');

    clearAvailabilityDrafts();

    expect(localStorage.getItem('availability-draft:u1:check-1')).toBeNull();
    expect(localStorage.getItem('availability-draft:u2:check-2')).toBeNull();
    expect(localStorage.getItem('vite-ui-theme')).toBe('dark');
    expect(localStorage.getItem('availability-draft-other')).toBe('kept');
  });
});
