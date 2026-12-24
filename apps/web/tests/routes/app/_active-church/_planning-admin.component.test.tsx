import { screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { switchActiveChurch } from '@/shared/utils/active-church-switch';
import {
  activeChurchApiMock,
  resolvedActiveChurchStatus,
} from '@/tests/setup/active-church';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const { listCycles } = vi.hoisted(() => ({ listCycles: vi.fn() }));

vi.mock('@/utils/api-instances', async () => ({
  adminApi: { listCycles },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => <main>{children}</main>,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

const CYCLES = {
  cycles: [],
  counts: { draft: 0, open: 0, past: 0 },
  pastMatching: 0,
  currentCycleId: null,
  next: { startDate: '2027-01-01', endDate: '2027-01-31', isDue: false },
};

const FORBIDDEN = new AxiosError('Forbidden', '403', undefined, undefined, {
  status: 403,
  statusText: 'Forbidden',
  data: { error: 'FORBIDDEN' },
  headers: {},
  config: { headers: new AxiosHeaders() },
});

/** Leaves `page` for a Church with Volunteer Scheduling off, whose options carry no scheduling area. */
async function switchFrom(page: string) {
  const left = renderRoute({ initialPath: page, churchTimezone: 'UTC' });
  await waitFor(() => expect(left.router.state.status).toBe('idle'));
  expect(left.router.state.location.pathname).toBe(page);
  let landedAt = '';
  await switchActiveChurch({
    availableAreas: ['dashboard'],
    churchId: 'church-2',
    churchName: 'Igreja Central',
    destination: page,
    navigate: ({ destination }) => {
      landedAt = destination;
    },
    queryClient: left.queryClient,
    selectActiveChurch: () => {
      activeChurchApiMock.getActiveChurchStatus.mockResolvedValue(
        resolvedActiveChurchStatus({ churchId: 'church-2' }),
      );
    },
  });
  // The switch reloads the app into the destination.
  left.unmount();
  return () => renderRoute({ initialPath: landedAt });
}

describe('switching Church on a calendar page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCycles.mockResolvedValue(CYCLES);
  });

  it.each([
    '/app/cycles',
    '/app/event-templates',
  ])('keeps an Admin on %s when the new Church has Volunteer Scheduling off', async (page) => {
    const load = await switchFrom(page);
    const { router } = load();

    await screen.findByRole('main');
    await waitFor(() => expect(router.state.status).toBe('idle'));
    expect(router.state.location.pathname).toBe(page);
  });

  it.each([
    '/app/cycles',
    '/app/event-templates',
  ])('lands on Início from %s when the new Church refuses the page', async (page) => {
    const load = await switchFrom(page);
    listCycles.mockRejectedValue(FORBIDDEN);
    listCycles.mockClear();
    const { router } = load();

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    // The new Church was asked, not guessed about.
    expect(listCycles).toHaveBeenCalled();
  });
});
