import { screen } from '@testing-library/react';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetAvailabilityCheck200,
  GetMinistrySchedule200,
} from '@/infrastructure/api/churchAPI.schemas';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const { getAvailabilityCheck, getMinistrySchedule } = vi.hoisted(() => ({
  getAvailabilityCheck: vi.fn(),
  getMinistrySchedule: vi.fn(),
}));

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {},
  volunteerApi: { getAvailabilityCheck, getMinistrySchedule },
  callerCapabilitiesApi: {
    getCallerCapabilities: async () =>
      callerCapabilitiesFixture({ hasVolunteerMembership: true }),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
  },
}));

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

function check(ministryName: string): GetAvailabilityCheck200 {
  return {
    id: 'check-1',
    ministryId: 'kids',
    ministryName,
    cycleId: 'october',
    cycleName: 'Outubro 2026',
    answerBy: null,
    state: 'pending',
    readOnly: false,
    days: [],
    counts: { openDays: 0, pastDays: 0, publishedDays: 0, openShifts: 0 },
  };
}

function schedule(ministryName: string): GetMinistrySchedule200 {
  return {
    ministryId: 'kids',
    ministryName,
    cycleId: 'october',
    cycleName: 'Outubro 2026',
    published: true,
    counts: { yourShifts: 0, events: 0, openPlaces: 0, people: 0 },
    options: { dates: [], sectors: [] },
    events: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

// The layout mounts every breadcrumb hook beside the page, on the page's own query.
describe('a page whose read is reset under its breadcrumb', () => {
  it.each([
    {
      page: 'an availability check',
      path: '/app/availability/check-1',
      queryKey: ['availability-check', 'check-1'],
      read: getAvailabilityCheck,
      answer: check,
    },
    {
      page: "a Ministry's Schedule",
      path: '/app/my-schedule/kids/october',
      queryKey: ['my-ministry-schedule', 'kids', 'october'],
      read: getMinistrySchedule,
      answer: schedule,
    },
  ])('loads $page again', async ({ path, queryKey, read, answer }) => {
    read.mockResolvedValue(answer('Before'));
    const { queryClient } = renderRoute({
      initialPath: path,
      churchTimezone: 'UTC',
    });
    expect((await screen.findAllByText(/Before/))[0]).toBeVisible();

    read.mockResolvedValue(answer('After'));
    await act(() => queryClient.resetQueries({ queryKey }));

    expect((await screen.findAllByText(/After/))[0]).toBeVisible();
    expect(screen.queryByText(/Before/)).toBeNull();
  });
});
