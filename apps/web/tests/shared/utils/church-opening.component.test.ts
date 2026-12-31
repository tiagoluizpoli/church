import { m } from '@church/i18n/messages';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OPENING_STORAGE_KEY,
  releaseBootOpening,
  rememberGiveUp,
  rememberOpening,
} from '@/shared/utils/church-opening';

const CHURCH = {
  churchId: 'church-b',
  name: 'Igreja Semente',
  timezone: 'UTC',
  accessLevel: 'member' as const,
  isOwner: false,
  availableAreas: ['dashboard' as const],
  logoUrl: 'https://files.test/semente.png',
  accentColor: null,
  lastOpenedAt: null,
  locality: null,
};

describe('church opening handoff', () => {
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    document.getElementById('church-opening-cover')?.remove();
    window.history.replaceState(null, '', '/');
    vi.useRealTimers();
  });

  it('hands the next page load what it needs to paint the same opening screen', () => {
    const message = m.church_opening({ churchName: CHURCH.name });
    rememberOpening({ church: CHURCH, message });

    expect(
      JSON.parse(sessionStorage.getItem(OPENING_STORAGE_KEY) ?? 'null'),
    ).toMatchObject({
      message,
      name: 'Igreja Semente',
      initials: 'IS',
      logoUrl: 'https://files.test/semente.png',
      accentColor: null,
    });
  });

  it('lifts the cover the boot script painted, and forgets the handoff', () => {
    vi.useFakeTimers();
    sessionStorage.setItem(OPENING_STORAGE_KEY, '{}');
    const cover = document.createElement('div');
    cover.id = 'church-opening-cover';
    document.body.append(cover);

    expect(releaseBootOpening()).toBe('switched');
    expect(cover).toHaveAttribute('data-leaving');
    expect(sessionStorage.getItem(OPENING_STORAGE_KEY)).toBeNull();
    vi.runAllTimers();
    expect(document.getElementById('church-opening-cover')).toBeNull();
  });

  it('reports no arrival when there was no cover to lift', () => {
    expect(releaseBootOpening()).toBeNull();
  });

  it('reports a reload the User asked for mid-switch, which has no cover', () => {
    rememberGiveUp();

    expect(releaseBootOpening()).toBe('reloaded');
    expect(sessionStorage.getItem(OPENING_STORAGE_KEY)).toBeNull();
  });
});
