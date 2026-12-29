import { m } from '@church/i18n/messages';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import {
  activeChurchApiMock,
  resolvedActiveChurchStatus,
} from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getSession = vi.fn();
const { getActiveChurchStatus, listActiveChurchOptions, selectActiveChurch } =
  activeChurchApiMock;

const reloadInto = vi.hoisted(() => vi.fn());
vi.mock('@/shared/utils/reload-into', () => ({ reloadInto }));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    signOut: vi.fn(),
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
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

interface ChurchChoice {
  churchId: string;
}

interface ChurchOptionInput extends ChurchChoice {
  name: string;
}

function church({ churchId, name }: ChurchOptionInput) {
  return {
    churchId,
    name,
    timezone: 'UTC',
    accessLevel: 'member',
    isOwner: false,
    availableAreas: ['dashboard'],
    lastOpenedAt: null,
  };
}

function renderSelectChurch(initialPath = '/app/select-church') {
  return renderRoute({ initialPath });
}

async function findOpenButton(churchName: string): Promise<HTMLElement> {
  const [button] = await screen.findAllByRole('button', {
    name: new RegExp(`^${churchName}`),
  });
  if (!button) throw new Error(`No church card for ${churchName}`);
  return button;
}

describe('select-church route (church lobby)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({
      data: { user: { id: 'u1', name: 'Dual Member' }, session: {} },
    });
  });

  it('shows a skeleton on first load, then keeps the content during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    listActiveChurchOptions.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { queryClient } = renderSelectChurch();

    const busy = await screen.findByLabelText(m.select_church_loading());
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    listActiveChurchOptions.mockReturnValue(new Promise(() => undefined));
    release({
      churches: [
        {
          churchId: 'church-a',
          name: 'Igreja Central',
          timezone: 'UTC',
          accessLevel: 'admin',
          isOwner: false,
          availableAreas: ['dashboard'],
          lastOpenedAt: null,
        },
      ],
    });
    expect((await screen.findAllByText('Igreja Central'))[0]).toBeVisible();
    expect(screen.queryByLabelText(m.select_church_loading())).toBeNull();

    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(listActiveChurchOptions).toHaveBeenCalledTimes(2),
    );
    expect(screen.getAllByText('Igreja Central')[0]).toBeVisible();
    expect(screen.queryByLabelText(m.select_church_loading())).toBeNull();
  });

  it("shows each Church's logo tile, with the initials for a Church that has none", async () => {
    listActiveChurchOptions.mockResolvedValue({
      churches: ['church-a', 'church-b'].map((churchId, index) => ({
        churchId,
        name: `Igreja ${churchId}`,
        timezone: 'UTC',
        accessLevel: 'member',
        isOwner: false,
        availableAreas: ['dashboard'],
        logoUrl: index === 0 ? 'https://files.test/a.png' : null,
        accentColor: null,
        lastOpenedAt: null,
      })),
    });
    renderSelectChurch();

    await findOpenButton('Igreja church-a');
    const tiles = screen.getAllByTestId('church-logo-tile');
    const logos = tiles.flatMap((tile) => [...tile.querySelectorAll('img')]);
    expect(logos.length).toBeGreaterThan(0);
    for (const logo of logos) {
      expect(logo).toHaveAttribute('src', 'https://files.test/a.png');
    }
    const initials = tiles.filter((tile) => !tile.querySelector('img'));
    expect(initials.length).toBeGreaterThan(0);
    for (const tile of initials) {
      expect(tile).toHaveTextContent('IC');
      // The name is said beside the tile, so the tile itself stays silent.
      expect(tile).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('tells same-named Churches apart by their Main Address locality', async () => {
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        ['church-a', 'Centro, Curitiba/PR'],
        ['church-b', 'Batel, Curitiba/PR'],
        ['church-c', null],
      ].map(([churchId, locality]) => ({
        churchId,
        name: 'Igreja Central',
        timezone: 'UTC',
        accessLevel: 'member',
        isOwner: false,
        availableAreas: ['dashboard'],
        logoUrl: null,
        accentColor: null,
        lastOpenedAt: null,
        locality,
      })),
    });
    renderSelectChurch();

    await findOpenButton('Igreja Central');
    expect(screen.getAllByText('Centro, Curitiba/PR')).not.toHaveLength(0);
    expect(screen.getAllByText('Batel, Curitiba/PR')).not.toHaveLength(0);
    expect(
      screen.getByTestId('select-church-option-church-c'),
    ).not.toHaveTextContent('/');
  });

  it('clears cached caller capabilities when signing out from the selector', async () => {
    listActiveChurchOptions.mockResolvedValue({
      churches: [church({ churchId: 'church-a', name: 'Igreja Central' })],
    });
    const { queryClient } = renderSelectChurch();
    const queryKey = ['caller-capabilities', 'u1', 'church-a'];
    queryClient.setQueryData(
      queryKey,
      callerCapabilitiesFixture({ churchId: 'church-a', isChurchAdmin: true }),
    );
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: m.user_menu_sign_out() }),
    );
    const options = vi.mocked(authClient.signOut).mock.calls[0]?.[0];
    const onSuccess = options?.fetchOptions?.onSuccess;
    if (!onSuccess) throw new Error('Sign out callback missing');
    getSession.mockResolvedValue({ data: null });
    await onSuccess({} as never);
    expect(queryClient.getQueryData(queryKey)).toBeUndefined();
  });

  it('lists every Church Membership with its name, role and last visit', async () => {
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        {
          churchId: 'church-a',
          name: 'Igreja Central',
          timezone: 'America/Sao_Paulo',
          accessLevel: 'admin',
          isOwner: false,
          availableAreas: ['dashboard', 'scheduling'],
          lastOpenedAt: null,
        },
        {
          churchId: 'church-b',
          name: 'Comunidade Esperança',
          timezone: 'UTC',
          accessLevel: 'member',
          isOwner: false,
          availableAreas: ['dashboard'],
          lastOpenedAt: null,
        },
      ],
    });

    renderSelectChurch();

    expect(await screen.findAllByText('Igreja Central')).not.toHaveLength(0);
    expect(await screen.findAllByText('Comunidade Esperança')).not.toHaveLength(
      0,
    );
    expect(
      await screen.findAllByText(
        new RegExp(`^${m.select_church_access_admin()} · `),
      ),
    ).not.toHaveLength(0);
    expect(
      await screen.findAllByText(
        new RegExp(`^${m.select_church_access_member()} · `),
      ),
    ).not.toHaveLength(0);
  });

  it("calls the Owner by that role on the Church's card", async () => {
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        {
          ...church({ churchId: 'church-a', name: 'Igreja Central' }),
          accessLevel: 'admin',
          isOwner: true,
        },
      ],
    });

    renderSelectChurch();

    expect(
      await screen.findAllByText(new RegExp(`^${m.access_role_owner()} · `)),
    ).not.toHaveLength(0);
    expect(
      screen.queryByText(new RegExp(`^${m.select_church_access_admin()} · `)),
    ).toBeNull();
  });

  it('selects a Church and reloads the app into the dashboard', async () => {
    const user = userEvent.setup();
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        {
          churchId: 'church-a',
          name: 'Igreja Central',
          timezone: 'America/Sao_Paulo',
          accessLevel: 'admin',
          isOwner: false,
          availableAreas: ['dashboard', 'scheduling'],
          lastOpenedAt: null,
        },
      ],
    });
    selectActiveChurch.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-a' }),
    );
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-a' }),
    );

    renderSelectChurch();
    await user.click(await findOpenButton('Igreja Central'));

    await waitFor(() => {
      expect(selectActiveChurch).toHaveBeenCalledWith({
        churchId: 'church-a',
      });
    });
    await waitFor(() => {
      expect(reloadInto).toHaveBeenCalledWith({ destination: '/app' });
    });
  });

  it('shows an error message when switching the Church fails', async () => {
    const user = userEvent.setup();
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        {
          churchId: 'church-a',
          name: 'Igreja Central',
          timezone: 'America/Sao_Paulo',
          accessLevel: 'admin',
          isOwner: false,
          availableAreas: ['dashboard', 'scheduling'],
          lastOpenedAt: null,
        },
      ],
    });
    selectActiveChurch.mockRejectedValue(new Error('network error'));

    const { router } = renderSelectChurch();
    await user.click(await findOpenButton('Igreja Central'));

    expect(
      await screen.findByText(m.select_church_switch_error()),
    ).toBeInTheDocument();
    // A first selection that fails leaves selection incomplete: still on the selector.
    expect(router.state.location.pathname).toBe('/app/select-church');
  });

  describe('when the Membership in the chosen Church has just ended (#1976)', () => {
    const CHOSEN = church({ churchId: 'church-a', name: 'Igreja Central' });
    const LEFT = church({ churchId: 'church-b', name: 'Comunidade' });
    const ALSO_LEFT = church({ churchId: 'church-c', name: 'Igreja Viva' });

    beforeEach(() => {
      selectActiveChurch.mockImplementation(
        async ({ churchId }: ChurchChoice) => {
          if (churchId !== CHOSEN.churchId) {
            return resolvedActiveChurchStatus({ churchId });
          }
          throw new AxiosError('refused', '404', undefined, undefined, {
            status: 404,
            data: { error: 'NOT_FOUND', message: 'Não encontramos.' },
          } as AxiosResponse);
        },
      );
    });

    async function choose(left: ReturnType<typeof church>[]) {
      listActiveChurchOptions
        .mockResolvedValueOnce({ churches: [CHOSEN, ...left] })
        .mockResolvedValue({ churches: left });
      renderSelectChurch();
      await userEvent.click(await findOpenButton(CHOSEN.name));
    }

    it('opens the one Church left', async () => {
      await choose([LEFT]);

      await waitFor(() =>
        expect(reloadInto).toHaveBeenCalledWith({ destination: '/app' }),
      );
      expect(selectActiveChurch).toHaveBeenLastCalledWith({
        churchId: LEFT.churchId,
      });
    });

    it.each([
      ['several Churches are', [LEFT, ALSO_LEFT]],
      ['no Church is', []],
    ])('says the switch failed when %s left', async (_, left) => {
      await choose(left);

      expect(
        await screen.findByText(m.select_church_switch_error()),
      ).toBeInTheDocument();
      expect(selectActiveChurch).toHaveBeenCalledExactlyOnceWith({
        churchId: CHOSEN.churchId,
      });
      expect(reloadInto).not.toHaveBeenCalled();
    });
  });

  it('keeps the current Active Church and stays on the selector when saving a switch fails', async () => {
    const user = userEvent.setup();
    getSession.mockResolvedValue({
      data: {
        user: { id: 'u1', name: 'Dual Member' },
        session: { activeOrganizationId: 'church-a' },
      },
    });
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        {
          churchId: 'church-a',
          name: 'Igreja Central',
          timezone: 'America/Sao_Paulo',
          accessLevel: 'admin',
          isOwner: false,
          availableAreas: ['dashboard', 'scheduling'],
          lastOpenedAt: null,
        },
        {
          churchId: 'church-b',
          name: 'Comunidade Esperança',
          timezone: 'UTC',
          accessLevel: 'member',
          isOwner: false,
          availableAreas: ['dashboard'],
          lastOpenedAt: null,
        },
      ],
    });
    selectActiveChurch.mockRejectedValue(new Error('Internal Server Error'));

    const { router } = renderSelectChurch(
      '/app/select-church?redirect=%2Fapp%2Fcycles',
    );
    await user.click(await findOpenButton('Comunidade Esperança'));

    expect(
      await screen.findByText(m.select_church_switch_error()),
    ).toBeInTheDocument();
    expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-b' });
    expect(router.state.location.pathname).toBe('/app/select-church');
    expect(router.state.location.search).toMatchObject({
      redirect: '/app/cycles',
    });
    expect(getActiveChurchStatus).not.toHaveBeenCalled();
    const routeContext = router.state.matches.at(-1)?.context;
    if (!routeContext || !('session' in routeContext)) {
      throw new Error('Selector route context has no session');
    }
    expect(routeContext.session.data?.session.activeOrganizationId).toBe(
      'church-a',
    );
  });

  it('reloads into the redirect target when the selected Church has the required capability', async () => {
    const user = userEvent.setup();
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        {
          churchId: 'church-a',
          name: 'Igreja Central',
          timezone: 'America/Sao_Paulo',
          accessLevel: 'admin',
          isOwner: false,
          availableAreas: ['dashboard', 'scheduling'],
          lastOpenedAt: null,
        },
      ],
    });
    selectActiveChurch.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-a' }),
    );
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-a' }),
    );

    renderSelectChurch('/app/select-church?redirect=%2Fapp%2Fcycles');
    await user.click(await findOpenButton('Igreja Central'));

    await waitFor(() => {
      expect(reloadInto).toHaveBeenCalledWith({ destination: '/app/cycles' });
    });
  });

  it('falls back to the dashboard when the selected target Church lacks the capability required by the redirect target', async () => {
    const user = userEvent.setup();
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        {
          churchId: 'church-b',
          name: 'Comunidade Esperança',
          timezone: 'UTC',
          accessLevel: 'member',
          isOwner: false,
          availableAreas: ['dashboard'],
          lastOpenedAt: null,
        },
      ],
    });
    selectActiveChurch.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-b' }),
    );
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-b' }),
    );

    renderSelectChurch('/app/select-church?redirect=%2Fapp%2Fschedules');
    await user.click(await findOpenButton('Comunidade Esperança'));

    await waitFor(() => {
      expect(reloadInto).toHaveBeenCalledWith({ destination: '/app' });
    });
  });

  it('shows a removal notice naming the former Church when redirected here with removedFrom', async () => {
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        {
          churchId: 'church-b',
          name: 'Comunidade Esperança',
          timezone: 'UTC',
          accessLevel: 'member',
          isOwner: false,
          availableAreas: ['dashboard'],
          lastOpenedAt: null,
        },
      ],
    });

    renderSelectChurch('/app/select-church?removedFrom=Igreja+Central');

    expect(
      await screen.findByText(
        m.no_access_removed_from({ churchName: 'Igreja Central' }),
      ),
    ).toBeVisible();
  });

  describe('opened from inside the app', () => {
    const TWO_CHURCHES = {
      churches: [
        {
          churchId: 'church-a',
          name: 'Igreja Central',
          timezone: 'UTC',
          accessLevel: 'member',
          isOwner: false,
          availableAreas: ['dashboard'],
          lastOpenedAt: null,
        },
        {
          churchId: 'church-b',
          name: 'Comunidade Esperança',
          timezone: 'UTC',
          accessLevel: 'member',
          isOwner: false,
          availableAreas: ['dashboard'],
          lastOpenedAt: null,
        },
      ],
    };

    beforeEach(() => {
      getSession.mockResolvedValue({
        data: {
          user: { id: 'u1', name: 'Dual Member' },
          session: { activeOrganizationId: 'church-a' },
        },
      });
      listActiveChurchOptions.mockResolvedValue(TWO_CHURCHES);
    });

    it('marks the Church you are in and offers a way back to it', async () => {
      renderSelectChurch('/app/select-church?redirect=%2Fapp%2Favailability');

      const current = await screen.findByTestId(
        'select-church-option-church-a',
      );
      expect(current).toHaveAttribute('aria-current', 'true');
      expect(current).toHaveTextContent(m.select_church_current());
      expect(
        screen.getByRole('link', {
          name: m.select_church_back_to({ churchName: 'Igreja Central' }),
        }),
      ).toHaveAttribute('href', '/app/availability');
    });

    it('goes back without switching when the current Church is chosen', async () => {
      const user = userEvent.setup();
      const { router } = renderSelectChurch(
        '/app/select-church?redirect=%2Fapp%2Favailability',
      );

      await user.click(
        await screen.findByTestId('select-church-option-church-a'),
      );

      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/app/availability'),
      );
      expect(selectActiveChurch).not.toHaveBeenCalled();
      expect(reloadInto).not.toHaveBeenCalled();
    });

    it('covers the page with the opening screen while the other Church opens', async () => {
      const user = userEvent.setup();
      selectActiveChurch.mockReturnValue(new Promise(() => undefined));
      renderSelectChurch('/app/select-church?redirect=%2Fapp');

      await user.click(
        await screen.findByTestId('select-church-option-church-b'),
      );

      expect(
        await screen.findByText(
          m.church_opening({ churchName: 'Comunidade Esperança' }),
        ),
      ).toBeVisible();
      expect(screen.queryByText(m.select_church_title())).toBeNull();
    });
  });

  it('says there is no access, not a choice, to a person with no Church (#2009)', async () => {
    listActiveChurchOptions.mockResolvedValue({ churches: [] });

    const { router } = renderSelectChurch();

    expect(await screen.findByText(m.no_access_title())).toBeVisible();
    expect(router.state.location.pathname).toBe('/app/no-access');
  });

  it('shows no removal notice on a plain, unprompted visit', async () => {
    listActiveChurchOptions.mockResolvedValue({
      churches: [church({ churchId: 'church-a', name: 'Igreja Central' })],
    });

    renderSelectChurch();

    await screen.findByText(m.select_church_title());
    expect(
      screen.queryByText(
        m.no_access_removed_from({ churchName: 'Igreja Central' }),
      ),
    ).toBeNull();
  });
});
