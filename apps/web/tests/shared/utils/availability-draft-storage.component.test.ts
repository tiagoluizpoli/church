import { afterEach, describe, expect, it } from 'vitest';
import { clearAvailabilityDrafts } from '@/shared/utils/availability-draft-storage';

afterEach(() => {
  localStorage.clear();
});

describe('clearAvailabilityDrafts', () => {
  it("drops only that user's availability drafts and keeps everything else", () => {
    localStorage.setItem('availability-draft:u1:check-1', '["shift-1"]');
    localStorage.setItem('availability-draft:u1:check-3', '[]');
    localStorage.setItem('availability-draft:u2:check-2', '[]');
    localStorage.setItem('availability-draft:u10:check-4', '[]');
    localStorage.setItem('vite-ui-theme', 'dark');
    localStorage.setItem('availability-draft-other', 'kept');

    clearAvailabilityDrafts({ userId: 'u1' });

    expect(localStorage.getItem('availability-draft:u1:check-1')).toBeNull();
    expect(localStorage.getItem('availability-draft:u1:check-3')).toBeNull();
    expect(localStorage.getItem('availability-draft:u2:check-2')).toBe('[]');
    expect(localStorage.getItem('availability-draft:u10:check-4')).toBe('[]');
    expect(localStorage.getItem('vite-ui-theme')).toBe('dark');
    expect(localStorage.getItem('availability-draft-other')).toBe('kept');
  });
});
