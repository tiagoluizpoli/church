import { m } from '@church/i18n/messages';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import UserMenu from '@/components/user-menu';
import { authClient } from '@/lib/auth-client';
import { getCachedSession } from '@/shared/utils/entry-gate-cache';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: { children: ReactNode; to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi.fn(),
    signOut: vi.fn(),
  },
}));

const mockedGetSession = vi.mocked(authClient.getSession);

interface SessionUser {
  name: string;
  email: string;
}

/** What the server answers for the signed-in person, or for nobody. */
function answerSession(user: SessionUser | null) {
  mockedGetSession.mockResolvedValue({
    data: user ? { user, session: {} } : null,
    error: null,
  } as never);
}

function renderUserMenu(queryClient = new QueryClient()) {
  return render(
    <QueryClientProvider client={queryClient}>
      <UserMenu />
    </QueryClientProvider>,
  );
}

/** The entry gate's own read, as `/app` makes it before the shell mounts. */
function entryGateClient(queryClient: QueryClient) {
  answerSession({ name: 'Ana Admin', email: 'ana@example.com' });
  return queryClient;
}

describe('UserMenu (F8)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('reads the session the entry gate already holds, without asking the server again', async () => {
    const queryClient = new QueryClient();
    await getCachedSession({ queryClient: entryGateClient(queryClient) });
    expect(mockedGetSession).toHaveBeenCalledTimes(1);

    renderUserMenu(queryClient);

    expect(
      screen.getByRole('button', {
        name: m.user_menu_account_label({ name: 'Ana Admin' }),
      }),
    ).toBeVisible();
    expect(mockedGetSession).toHaveBeenCalledTimes(1);
  });

  it('shows a loading skeleton while the session is pending', async () => {
    mockedGetSession.mockReturnValue(new Promise(() => {}) as never);

    renderUserMenu();

    const loading = screen.getByRole('status', {
      name: m.shell_account_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });
  });

  it('shows a Sign In link when there is no session', async () => {
    answerSession(null);

    renderUserMenu();

    expect(
      await screen.findByRole('link', { name: m.user_menu_sign_in() }),
    ).toHaveAttribute('href', '/login');
  });

  it('shows name and email in the menu label', async () => {
    answerSession({ name: 'Ana Admin', email: 'ana@example.com' });

    renderUserMenu();

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.user_menu_account_label({ name: 'Ana Admin' }),
      }),
    );

    expect(await screen.findByText('Ana Admin')).toBeVisible();
    expect(screen.getByText('ana@example.com')).toBeVisible();
  });

  it('renders two menu items — My account, then Sign Out — with no Church/Local Time control', async () => {
    answerSession({ name: 'Ana Church Admin', email: 'ana@example.com' });

    renderUserMenu();

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.user_menu_account_label({ name: 'Ana Church Admin' }),
      }),
    );

    const menuItems = await screen.findAllByRole('menuitem');
    expect(menuItems.map((item) => item.textContent)).toEqual([
      m.account_page_title(),
      m.user_menu_sign_out(),
    ]);
    expect(
      screen.queryByRole('menuitem', { name: /Church Time|Local Time/ }),
    ).not.toBeInTheDocument();
  });

  it('opens My account from its menu item, for everyone, with no delete button in the menu', async () => {
    answerSession({ name: 'Vera Volunteer', email: 'vera@example.com' });

    renderUserMenu();

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.user_menu_account_label({ name: 'Vera Volunteer' }),
      }),
    );

    expect(
      await screen.findByRole('menuitem', { name: m.account_page_title() }),
    ).toHaveAttribute('href', '/app/account');
    expect(
      screen.queryByRole('menuitem', { name: m.account_delete_title() }),
    ).not.toBeInTheDocument();
  });

  it('calls sign out when the Sign Out menu item is clicked', async () => {
    answerSession({ name: 'Leo Leader', email: 'leo@example.com' });

    renderUserMenu();

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.user_menu_account_label({ name: 'Leo Leader' }),
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: m.user_menu_sign_out() }),
    );

    await waitFor(() =>
      expect(authClient.signOut).toHaveBeenCalledWith(
        expect.objectContaining({ fetchOptions: expect.anything() }),
      ),
    );
  });
});
