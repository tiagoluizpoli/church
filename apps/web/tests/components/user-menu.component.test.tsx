import { m } from '@church/i18n/messages';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileDrawer } from '@/components/mobile-drawer';
import UserMenu from '@/components/user-menu';
import { authClient } from '@/lib/auth-client';
import {
  getCachedSession,
  SESSION_QUERY_KEY,
} from '@/shared/utils/entry-gate-cache';
import { stubImageLoading } from '@/tests/setup/fake-image';
import { accountApi } from '@/utils/api-instances';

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

vi.mock('@/utils/api-instances', () => ({
  accountApi: { getAccountPhoto: vi.fn() },
}));

const mockedGetSession = vi.mocked(authClient.getSession);
const mockedGetAccountPhoto = vi.mocked(accountApi.getAccountPhoto);

interface SessionUser {
  id?: string;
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
  beforeEach(() => {
    mockedGetAccountPhoto.mockResolvedValue({ photoUrl: null });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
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

  describe('the Account photo (#1803)', () => {
    const ANA = { id: 'user-ana', name: 'Ana Admin', email: 'ana@example.com' };
    const BRUNO = {
      id: 'user-bruno',
      name: 'Bruno Braga',
      email: 'bruno@example.com',
    };
    const ANA_PHOTO = 'https://storage.test/public/users/user-ana/photo/a.webp';

    function trigger(name: string) {
      return screen.findByRole('button', {
        name: m.user_menu_account_label({ name }),
      });
    }

    it('shows the photo instead of the initials, with empty alt text, in the rounded square', async () => {
      stubImageLoading({ width: 256, height: 256 });
      answerSession(ANA);
      mockedGetAccountPhoto.mockResolvedValue({ photoUrl: ANA_PHOTO });

      renderUserMenu();

      const button = await trigger(ANA.name);
      await waitFor(() =>
        expect(button.querySelector('img')).toHaveAttribute('src', ANA_PHOTO),
      );
      const photo = button.querySelector('img');
      expect(photo).toHaveAttribute('alt', '');
      expect(photo).toHaveClass('rounded-md');
      expect(button.querySelector('[data-slot="avatar"]')).toHaveClass(
        'size-9',
        'rounded-md',
      );
      expect(button).not.toHaveTextContent('AA');
    });

    it('shows the initials when there is no photo', async () => {
      stubImageLoading({ width: 256, height: 256 });
      answerSession(ANA);

      renderUserMenu();

      const button = await trigger(ANA.name);
      await waitFor(() => expect(mockedGetAccountPhoto).toHaveBeenCalled());
      expect(button).toHaveTextContent('AA');
      expect(button.querySelector('img')).toBeNull();
    });

    it('falls back to the initials when the photo fails to load', async () => {
      const { failed } = stubImageLoading({
        width: 256,
        height: 256,
        broken: [ANA_PHOTO],
      });
      answerSession(ANA);
      mockedGetAccountPhoto.mockResolvedValue({ photoUrl: ANA_PHOTO });

      renderUserMenu();

      const button = await trigger(ANA.name);
      await waitFor(() => expect(failed).toContain(ANA_PHOTO));
      expect(button).toHaveTextContent('AA');
      expect(button.querySelector('img')).toBeNull();
    });

    it("on a shared device, B signs in after A and never sees A's photo", async () => {
      stubImageLoading({ width: 256, height: 256 });
      const queryClient = new QueryClient();
      answerSession(ANA);
      mockedGetAccountPhoto.mockResolvedValueOnce({ photoUrl: ANA_PHOTO });
      renderUserMenu(queryClient);
      const anaButton = await trigger(ANA.name);
      await waitFor(() =>
        expect(anaButton.querySelector('img')).toHaveAttribute(
          'src',
          ANA_PHOTO,
        ),
      );

      // A signs out and B signs in on the same tab. Even with A's answer still
      // in the cache, and B's own read not back yet, B's menu shows B.
      let answerBruno: (answer: { photoUrl: null }) => void = () => {};
      mockedGetAccountPhoto.mockReturnValueOnce(
        new Promise((resolve) => {
          answerBruno = resolve;
        }),
      );
      answerSession(BRUNO);
      await act(() =>
        queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY }),
      );

      const brunoButton = await trigger(BRUNO.name);
      expect(brunoButton).toHaveTextContent('BB');
      expect(brunoButton.querySelector('img')).toBeNull();
      await act(async () => answerBruno({ photoUrl: null }));
      expect(brunoButton).toHaveTextContent('BB');
      expect(document.querySelector(`img[src="${ANA_PHOTO}"]`)).toBeNull();
    });
  });
});

describe('UserMenu as the foot of the phone menu', () => {
  it("shows the person's name on the row, and the name opens the menu", async () => {
    answerSession({
      id: 'user-1',
      name: 'Ana Souza',
      email: 'ana@example.com',
    });
    mockedGetAccountPhoto.mockResolvedValue({ photoUrl: null } as never);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <UserMenu wide />
      </QueryClientProvider>,
    );

    await userEvent.setup().click(await screen.findByText('Ana Souza'));

    expect(
      await screen.findByRole('menuitem', { name: m.account_page_title() }),
    ).toBeInTheDocument();
  });

  it('takes the focus in the phone menu, and closes alone on Escape', async () => {
    answerSession({ name: 'Ana Souza', email: 'ana@example.com' });
    mockedGetAccountPhoto.mockResolvedValue({ photoUrl: null } as never);
    const onOpenChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MobileDrawer
          open
          onOpenChange={onOpenChange}
          title="Menu"
          description="Menu"
          footer={<UserMenu wide />}
        >
          Início
        </MobileDrawer>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByText('Ana Souza'));
    const menu = await screen.findByRole('menu');

    expect(screen.getByTestId('mobile-drawer-content')).toContainElement(menu);
    await waitFor(() =>
      expect(menu.contains(document.activeElement)).toBe(true),
    );
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('gives the phone menu entries 44px', async () => {
    answerSession({ name: 'Ana Souza', email: 'ana@example.com' });
    mockedGetAccountPhoto.mockResolvedValue({ photoUrl: null } as never);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <UserMenu wide />
      </QueryClientProvider>,
    );
    await userEvent.setup().click(await screen.findByText('Ana Souza'));

    for (const item of await screen.findAllByRole('menuitem'))
      expect(item).toHaveClass('min-h-11');
  });
});
