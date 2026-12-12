import { m } from '@church/i18n/messages';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const listCycles = vi.fn();
const getSession = vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } } });

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    listCycles: (...args: unknown[]) => listCycles(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    signOut: vi.fn(),
    // Home greets the signed-in person by first name.
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({
  toast: { error: toastError, success: vi.fn(), info: vi.fn() },
}));

describe('/scheduling retired', () => {
  it('shows not-found with no redirect', async () => {
    renderRoute({ initialPath: '/app/scheduling', churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('heading', { name: m.shell_not_found_title() }),
    ).toBeVisible();
  });

  it('redirects a planning-admin refusal to "/" with no permission pop-up', async () => {
    listCycles.mockRejectedValue({
      isAxiosError: true,
      response: { status: 403 },
      message: 'Forbidden',
    });

    renderRoute({ initialPath: '/app/cycles', churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('heading', { level: 1, name: /, Any$/ }),
    ).toBeVisible();
    expect(toastError).not.toHaveBeenCalled();
  });
});
