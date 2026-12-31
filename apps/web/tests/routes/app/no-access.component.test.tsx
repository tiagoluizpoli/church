import { m } from '@church/i18n/messages';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import { renderRoute } from '@/tests/setup/render-route';

const getSession = vi.fn();

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    signOut: vi.fn(),
  },
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: { children: ReactNode }) => children,
}));

describe('no-access route (F10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({
      data: { user: { id: 'u1', email: 'marta@example.test' }, session: {} },
    });
  });

  it('shows generic copy on a plain, unprompted visit', async () => {
    renderRoute({ initialPath: '/app/no-access' });

    expect(await screen.findByText(m.no_access_title())).toBeVisible();
    expect(screen.getByText(m.no_access_generic_body())).toBeVisible();
  });

  it('shows in the centred full-screen panel, the focus on its heading (#1987)', async () => {
    renderRoute({ initialPath: '/app/no-access' });

    const panel = await screen.findByRole('region', {
      name: m.no_access_title(),
    });
    expect(panel).toHaveClass('mx-auto', 'text-center');
    expect(
      screen.getByRole('heading', { level: 1, name: m.no_access_title() }),
    ).toHaveFocus();
  });

  it('puts the panel inside the main landmark', async () => {
    renderRoute({ initialPath: '/app/no-access' });

    expect(await screen.findByRole('main')).toHaveTextContent(
      m.no_access_title(),
    );
  });

  it('names the former Church when redirected here with removedFrom', async () => {
    renderRoute({ initialPath: '/app/no-access?removedFrom=Igreja+Central' });

    expect(await screen.findByText(m.no_access_title())).toBeVisible();
    expect(
      screen.getByText(
        m.no_access_removed_from({ churchName: 'Igreja Central' }),
      ),
    ).toBeVisible();
  });

  it.each([
    '/app/no-access',
    '/app/no-access?removedFrom=Igreja+Central',
  ])('says which e-mail is signed in, at %s (#2009)', async (initialPath) => {
    renderRoute({ initialPath });

    expect(
      await screen.findByText(
        m.no_access_signed_in_as({ email: 'marta@example.test' }),
      ),
    ).toBeVisible();
  });

  it('links to My account, so a person with no Church can still delete it', async () => {
    renderRoute({ initialPath: '/app/no-access' });

    expect(
      await screen.findByRole('link', { name: m.account_page_title() }),
    ).toHaveAttribute('href', '/app/account');
  });

  it('signs out and navigates to /login when the Sign out button is clicked', async () => {
    vi.mocked(authClient.signOut).mockImplementation((async ({
      fetchOptions,
    }: {
      fetchOptions: { onSuccess: () => void };
    }) => {
      getSession.mockResolvedValue({ data: null });
      fetchOptions.onSuccess();
    }) as never);
    const { router } = renderRoute({ initialPath: '/app/no-access' });

    await screen.findByText(m.no_access_title());

    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: m.no_access_sign_out() }),
    );

    await waitFor(() => expect(authClient.signOut).toHaveBeenCalled());
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });
});
