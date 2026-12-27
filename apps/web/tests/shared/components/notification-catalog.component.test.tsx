import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationRow } from '@/features/core/notifications/components/notification-row';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import { TimezoneProvider } from '@/shared/components/timezone-provider';

const published: GetNotifications200ItemsItem = {
  id: '22222222-2222-4222-8222-222222222222',
  kind: 'schedule_published',
  category: 'schedules',
  needsAction: false,
  createdAt: '2026-12-20T12:00:00.000Z',
  data: {
    cycleId: '22222222-2222-4222-8222-222222222222',
    cycleName: 'Dezembro 2026',
    ministryId: '22222222-2222-4222-8222-222222222222',
    ministryName: 'Louvor',
    churchTimezone: 'America/Sao_Paulo',
    shifts: [],
  },
};

afterEach(() => vi.restoreAllMocks());

describe('the notice catalog', () => {
  it('refuses to show a notice outside its provider, so no row reads as an unknown kind', () => {
    // React reports the thrown render to the console; the throw is the point.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() =>
      render(
        <TimezoneProvider churchTimezone="UTC">
          <NotificationRow item={published} read={false} onOpen={vi.fn()} />
        </TimezoneProvider>,
      ),
    ).toThrow(
      'useNotificationCatalog must be used within a NotificationCatalogProvider',
    );
  });
});
