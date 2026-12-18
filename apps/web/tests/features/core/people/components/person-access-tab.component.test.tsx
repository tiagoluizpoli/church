import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetPerson200,
  GetPerson200MinistriesItem,
} from '@/infrastructure/api/churchAPI.schemas';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const getPerson = vi.fn();
const grantAccessRole = vi.fn();
const revokeAccessRole = vi.fn();
const changeMinistryAccess = vi.fn();
const listMinistryRoles = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  peopleApi: {
    getPerson: (...args: unknown[]) => getPerson(...args),
    listPeople: vi.fn(),
    grantAccessRole: (...args: unknown[]) => grantAccessRole(...args),
    revokeAccessRole: (...args: unknown[]) => revokeAccessRole(...args),
    changeMinistryAccess: (...args: unknown[]) => changeMinistryAccess(...args),
  },
  adminApi: {
    listMinistries: vi.fn().mockResolvedValue({ ministries: [] }),
    listMinistryRoles: (...args: unknown[]) => listMinistryRoles(...args),
  },
  callerCapabilitiesApi: {
    getCallerCapabilities: (...args: unknown[]) =>
      getCallerCapabilities(...args),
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
  AppShell: ({
    children,
    breadcrumbOverrides,
  }: ChildrenProps & {
    breadcrumbOverrides?: { label: string | null }[];
  }) => (
    <>
      <nav data-testid="crumbs">
        {breadcrumbOverrides?.map((o) => o.label).join('|')}
      </nav>
      {children}
    </>
  ),
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

type ChurchAccess = NonNullable<GetPerson200['churchAccess']>;

const NAME = 'Ana Souza';
const ADMIN = { role: 'admin', canTakeAway: true };
const OWNER = { role: 'owner', canTakeAway: false };

function card(
  overrides: Partial<GetPerson200MinistriesItem> = {},
): GetPerson200MinistriesItem {
  return {
    membershipId: 'mm-worship',
    ministryId: 'm-worship',
    ministryName: 'Worship',
    ministryAccessLevel: 'volunteer',
    isLastLeader: false,
    roles: [{ id: 'r-singer', name: 'Singer', archived: false }],
    canEditRoles: false,
    canChangeMinistryAccess: true,
    canDropLeadership: false,
    canEndMembership: false,
    ...overrides,
  };
}

/** What the Owner reads of a plain Member, unless told otherwise. */
function detail(
  churchAccess: Partial<ChurchAccess> = {},
  ministries: GetPerson200MinistriesItem[] = [],
): GetPerson200 {
  return {
    id: 'mem-1',
    name: NAME,
    email: 'ana@example.com',
    addableMinistries: [],
    volunteersInAnotherChurch: false,
    churchAccess: {
      accessLevel: 'member',
      isOwner: false,
      isSelf: false,
      canGiveRoles: true,
      roles: [],
      givableRoles: ['admin', 'finance'],
      ownershipTransfer: { pending: null, start: null },
      ...churchAccess,
    },
    ministries,
  };
}

const adminDetail = (churchAccess: Partial<ChurchAccess> = {}) =>
  detail({
    accessLevel: 'admin',
    roles: [ADMIN],
    givableRoles: [],
    ...churchAccess,
  });

/** What a Ministry leader sees of somebody else: no Church access at all. */
function leaderView(): GetPerson200 {
  const { churchAccess: _hidden, ...rest } = detail();
  return rest;
}

/** A leader's own page: what they may drop, and nothing to give. */
const ownAsLeader = () =>
  detail({ isSelf: true, canGiveRoles: false, givableRoles: [] }, [
    card({
      ministryAccessLevel: 'leader',
      canChangeMinistryAccess: false,
      canDropLeadership: true,
    }),
  ]);

function refusal(status: number, error: string) {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
    data: { error, message: error },
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ isChurchAdmin: true }),
  );
  listMinistryRoles.mockResolvedValue({
    roles: [{ id: 'r-singer', name: 'Singer' }],
  });
});

afterEach(() => overwriteGetLocale(() => 'pt-BR'));

const open = () =>
  renderRoute({
    initialPath: '/app/people/mem-1/access',
    churchTimezone: 'UTC',
  });

const rolesTable = () =>
  screen.findByRole('grid', {
    name: m.person_access_list_label({ name: NAME }),
  });

/** The Church's line, or a Ministry's. */
async function line(place: string = m.person_access_church()) {
  return within(await rolesTable()).findByRole('row', { name: place });
}

const takeName = (role: string = m.access_role_admin()) =>
  m.person_access_take({ role, name: NAME });
const dropName = (role: string = m.access_role_admin()) =>
  m.person_access_drop_named({ role });

type User = ReturnType<typeof userEvent.setup>;

/** Presses the chip's button on the Church's line, and reads the confirmation. */
async function askToTake(user: User, name = takeName()) {
  await user.click(within(await line()).getByRole('button', { name }));
  return screen.findByRole('alertdialog');
}

async function openGive(user: User, name: string = m.person_access_give()) {
  await user.click(await screen.findByRole('button', { name }));
  const dialog = await screen.findByRole('dialog');
  await waitForDialogFocus();
  return dialog;
}

const role = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole('radio', { name });

const press = (user: User, dialog: HTMLElement, name: string) =>
  user.click(within(dialog).getByRole('button', { name }));

describe('the Acesso tab', () => {
  it('lists the Church, then a line per Ministry: the roles given, and the greyed Voluntário without a button', async () => {
    getPerson.mockResolvedValue(
      detail(
        {
          accessLevel: 'admin',
          roles: [ADMIN, { role: 'finance', canTakeAway: false }],
          givableRoles: [],
        },
        [
          card({ ministryAccessLevel: 'leader' }),
          card({
            membershipId: 'mm-kids',
            ministryId: 'm-kids',
            ministryName: 'Kids',
          }),
        ],
      ),
    );
    open();

    const church = await line();
    expect(church).toHaveTextContent('Administrador');
    expect(church).toHaveTextContent('Financeiro');
    // Financeiro is the Owner's to take: no button beside it.
    expect(
      within(church)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Tirar Administrador de Ana Souza']);

    const worship = await line('Worship');
    expect(worship).toHaveTextContent('Líder do ministério');
    expect(worship).toHaveTextContent('Voluntário');
    expect(
      within(worship)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Tirar Líder do ministério em Worship de Ana Souza']);

    const kids = await line('Kids');
    expect(kids).toHaveTextContent('Voluntário');
    expect(kids).not.toHaveTextContent('Líder');
    expect(
      within(kids)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Dar perfil em Kids']);
    expect(screen.getByText(m.person_access_note())).toBeVisible();
  });

  it('gives a leader their own roles to drop, without + and Dar perfil', async () => {
    getPerson.mockResolvedValue(ownAsLeader());
    open();

    const worship = await line('Worship');
    expect(
      within(worship)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Largar']);
    expect(await line()).toHaveTextContent(m.person_access_none());
    expect(
      screen.queryByRole('button', { name: m.person_access_give() }),
    ).not.toBeInTheDocument();
  });

  it.each([
    {
      locale: 'pt-BR',
      reader: 'the Owner',
      isSelf: true,
      owner: 'Responsável',
      note: 'Você gerencia a igreja inteira: pessoas, ministérios e configurações. Toda igreja tem uma pessoa responsável, por isso este acesso não pode ser alterado.',
    },
    {
      locale: 'pt-BR',
      reader: 'an Admin',
      isSelf: false,
      owner: 'Responsável',
      note: 'Gerencia a igreja inteira: pessoas, ministérios e configurações. Toda igreja tem uma pessoa responsável, por isso este acesso não pode ser alterado.',
    },
    {
      locale: 'en',
      reader: 'the Owner',
      isSelf: true,
      owner: 'Owner',
      note: "You manage the whole Church: people, Ministries and settings. Every Church has one Owner, so this access can't be changed.",
    },
    {
      locale: 'en',
      reader: 'an Admin',
      isSelf: false,
      owner: 'Owner',
      note: "Manages the whole Church: people, Ministries and settings. Every Church has one Owner, so this access can't be changed.",
    },
  ] as const)('shows $reader who the Owner is, why, and no button, in $locale', async ({
    locale,
    isSelf,
    owner,
    note,
  }) => {
    overwriteGetLocale(() => locale);
    getPerson.mockResolvedValue(
      adminDetail({ isOwner: true, isSelf, roles: [OWNER] }),
    );
    open();

    const church = await line();
    expect(within(church).getByText(owner)).toBeVisible();
    expect(screen.getByText(note)).toBeVisible();
    expect(
      within(church).queryByText(m.access_role_admin()),
    ).not.toBeInTheDocument();
    expect(within(church).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('Dar perfil', () => {
  it('gives Administrador only once confirmed, and shows it on the tab', async () => {
    const user = userEvent.setup();
    let promoted = false;
    getPerson.mockImplementation(async () =>
      promoted ? adminDetail({ givableRoles: ['finance'] }) : detail(),
    );
    grantAccessRole.mockImplementation(async () => {
      promoted = true;
      return {
        memberId: 'mem-1',
        role: 'admin',
        ministryId: null,
        changed: true,
      };
    });
    open();

    const first = await openGive(user);
    expect(
      within(first).getByText(m.person_access_give_title({ name: NAME })),
    ).toBeVisible();
    expect(
      within(first).getByRole('button', { name: m.person_access_give() }),
    ).toBeDisabled();
    await user.click(role(first, 'Administrador'));
    await press(user, first, m.people_access_cancel());
    expect(grantAccessRole).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );

    const dialog = await openGive(user);
    // Every opening starts clean.
    expect(role(dialog, 'Administrador')).not.toBeChecked();
    await user.click(role(dialog, 'Administrador'));
    expect(
      within(dialog).getByText(m.person_access_give_whole_church()),
    ).toBeVisible();
    await press(user, dialog, m.person_access_give());

    await waitFor(() =>
      expect(grantAccessRole).toHaveBeenCalledWith('mem-1', {
        role: 'admin',
        ministryId: null,
      }),
    );
    expect(grantAccessRole).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        'Ana Souza agora tem o perfil Administrador.',
      ),
    );
    expect(
      await within(await line()).findByText('Administrador'),
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('lets the Owner give Financeiro', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail());
    grantAccessRole.mockResolvedValue({ changed: true });
    open();

    const dialog = await openGive(user);
    await user.click(role(dialog, 'Financeiro'));
    await press(user, dialog, m.person_access_give());
    await waitFor(() =>
      expect(grantAccessRole).toHaveBeenCalledWith('mem-1', {
        role: 'finance',
        ministryId: null,
      }),
    );
  });

  it('never lists Responsável', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail({}, [card()]));
    open();

    const dialog = await openGive(user);
    expect(
      within(
        within(dialog).getByRole('radiogroup', {
          name: m.person_access_give_role_legend(),
        }),
      )
        .getAllByRole('radio')
        .map((radio) => radio.getAttribute('value') ?? radio.id),
    ).toHaveLength(3);
    expect(within(dialog).queryByText('Responsável')).not.toBeInTheDocument();
  });

  /** Each role with its reason, or that it can be given. */
  const reasons = (dialog: HTMLElement) =>
    ['Administrador', 'Financeiro', 'Líder do ministério'].map((name) => {
      const radio = role(dialog, name);
      return radio.getAttribute('aria-disabled') === 'true'
        ? document.getElementById(
            radio.getAttribute('aria-describedby')?.split(' ')[1] ?? '',
          )?.textContent
        : 'can be given';
    });

  it.each([
    {
      who: 'an Admin on a Member',
      person: detail({ givableRoles: ['admin'] }, [card()]),
      expected: [
        'can be given',
        'Só o Responsável dá este perfil.',
        'can be given',
      ],
    },
    {
      who: 'an Admin on their own page',
      person: detail(
        {
          isSelf: true,
          accessLevel: 'admin',
          roles: [ADMIN],
          givableRoles: [],
        },
        [card()],
      ),
      expected: [
        'Você já tem este perfil.',
        'Ninguém dá este perfil a si mesmo.',
        'can be given',
      ],
    },
    {
      who: 'the Owner on their own page',
      person: detail(
        {
          isSelf: true,
          isOwner: true,
          accessLevel: 'admin',
          roles: [OWNER],
          givableRoles: [],
        },
        [card()],
      ),
      expected: [
        'Ninguém dá este perfil a si mesmo.',
        'Ninguém dá este perfil a si mesmo.',
        'can be given',
      ],
    },
    {
      who: 'an Admin on the Owner’s page',
      person: detail(
        {
          isOwner: true,
          accessLevel: 'admin',
          roles: [OWNER],
          givableRoles: [],
        },
        [card({ ministryAccessLevel: 'leader' })],
      ),
      expected: [
        'O Responsável já pode tudo que este perfil permite.',
        'Só o Responsável dá este perfil.',
        'Já é líder em todos os ministérios de que participa.',
      ],
    },
    {
      who: 'the Owner on an Admin in no Ministry',
      person: adminDetail({ givableRoles: ['finance'] }),
      expected: [
        'Ana Souza já tem este perfil.',
        'can be given',
        'Para ser líder, a pessoa precisa primeiro estar em um ministério.',
      ],
    },
  ])('says why a role can’t be given: $who', async ({ person, expected }) => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(person);
    open();

    expect(reasons(await openGive(user))).toEqual(expected);
  });

  it('points somebody in no Ministry to Adicionar a um ministério', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail());
    const { router } = open();

    const dialog = await openGive(user);
    await user.click(
      within(dialog).getByRole('link', {
        name: m.people_add_to_ministry_open(),
      }),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/people/mem-1'),
    );
  });

  it('offers Líder only in the person’s Ministries, and goes on in the change-level dialog', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({}, [
        card({
          membershipId: 'mm-choir',
          ministryId: 'm-choir',
          ministryName: 'Choir',
          ministryAccessLevel: 'leader',
        }),
        card({
          membershipId: 'mm-kids',
          ministryId: 'm-kids',
          ministryName: 'Kids',
        }),
        card(),
      ]),
    );
    changeMinistryAccess.mockResolvedValue({ changed: true });
    open();

    const dialog = await openGive(user);
    await user.click(role(dialog, 'Líder do ministério'));
    const places = within(dialog).getByRole('radiogroup', {
      name: m.person_access_give_place_legend(),
    });
    expect(within(places).getAllByRole('radio')).toHaveLength(3);
    expect(role(places, 'Choir')).toHaveAttribute('aria-disabled', 'true');
    const goOn = within(dialog).getByRole('button', {
      name: m.person_access_give_continue(),
    });
    expect(goOn).toBeDisabled();
    await user.click(role(places, 'Worship'));
    await user.click(goOn);

    const level = await screen.findByRole('dialog', {
      name: m.people_make_leader_title({ name: NAME, ministry: 'Worship' }),
    });
    expect(changeMinistryAccess).not.toHaveBeenCalled();
    await press(user, level, m.people_make_leader());
    await waitFor(() =>
      expect(changeMinistryAccess).toHaveBeenCalledWith('mem-1', 'mm-worship', {
        accessLevel: 'leader',
      }),
    );
    expect(grantAccessRole).not.toHaveBeenCalled();
  });

  it('opens from a Ministry’s + with Líder and that Ministry chosen', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({}, [
        card(),
        card({
          membershipId: 'mm-kids',
          ministryId: 'm-kids',
          ministryName: 'Kids',
        }),
      ]),
    );
    open();
    await line('Kids');
    await user.click(
      within(await line('Kids')).getByRole('button', {
        name: m.person_access_give_in({ ministry: 'Kids' }),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(role(dialog, 'Líder do ministério')).toBeChecked();
    expect(role(dialog, 'Kids')).toBeChecked();
    expect(
      within(dialog).getByRole('button', {
        name: m.person_access_give_continue(),
      }),
    ).toBeEnabled();
  });

  it('is driven by the keyboard alone', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail({ givableRoles: ['admin'] }, [card()]));
    grantAccessRole.mockResolvedValue({ changed: true });
    open();

    const dialog = await openGive(user);
    role(dialog, 'Administrador').focus();
    // The arrow skips Financeiro, which an Admin can't give.
    await user.keyboard('{ArrowDown}');
    await waitFor(() =>
      expect(role(dialog, 'Líder do ministério')).toBeChecked(),
    );
    await user.keyboard('{ArrowUp}');
    await waitFor(() => expect(role(dialog, 'Administrador')).toBeChecked());
    within(dialog)
      .getByRole('button', { name: m.person_access_give() })
      .focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(grantAccessRole).toHaveBeenCalledTimes(1));
  });

  it('picks the only role that can be given with Space', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({ isSelf: true, roles: [ADMIN], givableRoles: [] }, [card()]),
    );
    open();

    const dialog = await openGive(user);
    role(dialog, 'Líder do ministério').focus();
    await user.keyboard(' ');
    await waitFor(() =>
      expect(role(dialog, 'Líder do ministério')).toBeChecked(),
    );
  });

  it('says nothing changed when someone else already gave the same role', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail());
    grantAccessRole.mockResolvedValue({ changed: false });
    open();

    const dialog = await openGive(user);
    await user.click(role(dialog, 'Administrador'));
    await press(user, dialog, m.person_access_give());

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.people_access_already_changed_toast({ name: NAME }),
      ),
    );
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it('explains a stale refusal, closes, and reads the person again', async () => {
    const user = userEvent.setup();
    let stale = true;
    getPerson.mockImplementation(async () =>
      stale ? detail() : detail({ givableRoles: ['admin'] }),
    );
    grantAccessRole.mockImplementation(async () => {
      stale = false;
      throw refusal(403, 'FORBIDDEN');
    });
    open();

    const dialog = await openGive(user);
    await user.click(role(dialog, 'Financeiro'));
    await press(user, dialog, m.person_access_give());

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(m.error_forbidden()),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(role(await openGive(user), 'Financeiro')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('stays open with the reason and the choice after an unexpected error', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail());
    grantAccessRole.mockRejectedValue(new Error('network'));
    open();

    const dialog = await openGive(user);
    await user.click(role(dialog, 'Administrador'));
    await press(user, dialog, m.person_access_give());

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      m.people_access_failed(),
    );
    expect(role(dialog, 'Administrador')).toBeChecked();
    expect(
      within(dialog).getByRole('button', { name: m.person_access_give() }),
    ).toBeEnabled();
  });
});

describe('taking a role away', () => {
  it('takes Administrador only after confirmation, naming the person', async () => {
    const user = userEvent.setup();
    let held = true;
    getPerson.mockImplementation(async () => (held ? adminDetail() : detail()));
    revokeAccessRole.mockImplementation(async () => {
      held = false;
      return {
        memberId: 'mem-1',
        role: 'admin',
        ministryId: null,
        changed: true,
      };
    });
    open();

    const first = await askToTake(user);
    expect(
      within(first).getByText('Tirar Administrador de Ana Souza?'),
    ).toBeVisible();
    await press(user, first, m.people_access_cancel());
    expect(revokeAccessRole).not.toHaveBeenCalled();

    await press(user, await askToTake(user), m.person_access_take_confirm());

    await waitFor(() =>
      expect(revokeAccessRole).toHaveBeenCalledWith('mem-1', {
        role: 'admin',
        ministryId: null,
      }),
    );
    expect(revokeAccessRole).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.person_access_taken_toast({ name: NAME, role: 'Administrador' }),
      ),
    );
    await waitFor(async () =>
      expect(await line()).toHaveTextContent(m.person_access_none()),
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    // The button that had focus is gone; the reader stays in the tab.
    await waitFor(() =>
      expect(
        screen.getByRole('region', { name: m.person_access_title() }),
      ).toHaveFocus(),
    );
  });

  it('sends one request while the change is pending', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(adminDetail());
    revokeAccessRole.mockReturnValue(new Promise(() => {}));
    open();

    const dialog = await askToTake(user);
    expect(
      within(dialog).getByText(
        m.person_access_take_admin_description({ name: NAME }),
      ),
    ).toBeVisible();
    await press(user, dialog, m.person_access_take_confirm());

    const pending = await within(dialog).findByRole('button', {
      name: m.people_access_saving(),
    });
    expect(pending).toBeDisabled();
    await user.click(pending);
    expect(revokeAccessRole).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape only once the change is no longer pending', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(adminDetail());
    revokeAccessRole.mockReturnValue(new Promise(() => {}));
    open();

    const dialog = await askToTake(user);
    await press(user, dialog, m.person_access_take_confirm());
    await within(dialog).findByRole('button', {
      name: m.people_access_saving(),
    });
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeVisible();
  });

  it("explains the refusal on a stale page and refreshes the tab into the Owner's state", async () => {
    const user = userEvent.setup();
    let stale = true;
    getPerson.mockImplementation(async () =>
      stale ? adminDetail() : adminDetail({ isOwner: true, roles: [OWNER] }),
    );
    revokeAccessRole.mockImplementation(async () => {
      stale = false;
      throw refusal(409, 'CHURCH_OWNER_ROLE_FIXED');
    });
    open();

    await press(user, await askToTake(user), m.person_access_take_confirm());

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'O acesso do Responsável por esta Igreja não pode ser alterado.',
      ),
    );
    expect(await within(await line()).findByText('Responsável')).toBeVisible();
    expect(
      screen.getByText(
        /^Gerencia a igreja inteira.* este acesso não pode ser alterado\.$/,
      ),
    ).toBeVisible();
    expect(within(await line()).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('shows a retryable failure for an unexpected error', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(adminDetail());
    revokeAccessRole.mockRejectedValue(new Error('network'));
    open();

    await press(user, await askToTake(user), m.person_access_take_confirm());

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(m.people_access_failed()),
    );
    expect(
      within(await line()).getByRole('button', { name: takeName() }),
    ).toBeEnabled();
  });

  it('takes Líder through the change-level dialog, Roles step included', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({}, [card({ ministryAccessLevel: 'leader', roles: [] })]),
    );
    changeMinistryAccess.mockResolvedValue({ changed: true });
    open();

    await user.click(
      within(await line('Worship')).getByRole('button', {
        name: takeName('Líder do ministério em Worship'),
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: m.people_make_volunteer_title({ name: NAME, ministry: 'Worship' }),
    });
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );
    await press(user, dialog, m.people_make_volunteer());
    await waitFor(() =>
      expect(changeMinistryAccess).toHaveBeenCalledWith('mem-1', 'mm-worship', {
        accessLevel: 'volunteer',
        roleIds: ['r-singer'],
      }),
    );
  });
});

describe('Largar', () => {
  it('warns before dropping Administrador and stays on the person when leader scope still shows them', async () => {
    const user = userEvent.setup();
    let dropped = false;
    getPerson.mockImplementation(async () =>
      dropped ? leaderView() : adminDetail({ isSelf: true }),
    );
    revokeAccessRole.mockImplementation(async () => {
      dropped = true;
      return {
        memberId: 'mem-1',
        role: 'admin',
        ministryId: null,
        changed: true,
      };
    });
    const { router, queryClient } = open();

    const button = within(await line()).getByRole('button', {
      name: dropName(),
    });
    expect(button).toHaveTextContent('Largar');
    await user.click(button);
    // Privileged invite options cached while the caller was an admin.
    queryClient.setQueryData(['ministries', 'c', 'list'], { ministries: [1] });
    queryClient.setQueryData(['invitations', 'c'], { items: [1] });
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Largar Administrador?')).toBeVisible();
    expect(
      within(dialog).getByText(/Só outra pessoa pode devolver este perfil\.$/),
    ).toBeVisible();
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    await press(user, dialog, m.person_access_drop());

    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: m.person_access_title() }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('heading', { name: NAME, level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe('/app/people/mem-1');
    expect(getCallerCapabilities.mock.calls.length).toBeGreaterThan(1);
    expect(
      queryClient.getQueryData(['ministries', 'c', 'list']),
    ).toBeUndefined();
    expect(queryClient.getQueryData(['invitations', 'c'])).toBeUndefined();
    expect(toastSuccess).toHaveBeenCalledWith(
      m.person_access_dropped_toast({ role: 'Administrador' }),
    );
  });

  it('leaves an Admin who also leads on their own Acesso tab, as a leader', async () => {
    const user = userEvent.setup();
    let dropped = false;
    getPerson.mockImplementation(async () =>
      dropped ? ownAsLeader() : adminDetail({ isSelf: true }),
    );
    revokeAccessRole.mockImplementation(async () => {
      dropped = true;
      return { changed: true };
    });
    const { router } = open();

    await press(
      user,
      await askToTake(user, dropName()),
      m.person_access_drop(),
    );
    expect(await line('Worship')).toHaveTextContent('Líder do ministério');
    expect(router.state.location.pathname).toBe('/app/people/mem-1/access');
    expect(
      screen.queryByRole('button', { name: m.person_access_give() }),
    ).not.toBeInTheDocument();
  });

  it('goes Home after dropping Administrador when no remaining scope shows the member', async () => {
    const user = userEvent.setup();
    let dropped = false;
    getPerson.mockImplementation(async () => {
      if (dropped) throw refusal(403, 'FORBIDDEN');
      return adminDetail({ isSelf: true });
    });
    revokeAccessRole.mockImplementation(async () => {
      dropped = true;
      return { changed: true };
    });
    const { router } = open();

    const dialog = await askToTake(user, dropName());
    getCallerCapabilities.mockResolvedValue(callerCapabilitiesFixture());
    await press(user, dialog, m.person_access_drop());

    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(/^\/app(\/dashboard)?$/),
    );
    expect(
      screen.queryByRole('heading', { name: m.person_access_title() }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('ana@example.com')).not.toBeInTheDocument();
  });

  it('goes Home after a leader drops the only leadership they have', async () => {
    const user = userEvent.setup();
    let dropped = false;
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    getPerson.mockImplementation(async () => {
      if (dropped) throw refusal(403, 'FORBIDDEN');
      return ownAsLeader();
    });
    changeMinistryAccess.mockImplementation(async () => {
      dropped = true;
      return { changed: true };
    });
    const { router } = open();

    await user.click(
      within(await line('Worship')).getByRole('button', {
        name: dropName('Líder do ministério em Worship'),
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Largar Líder do ministério em Worship?',
    });
    expect(
      within(dialog).getByText(/Só outra pessoa pode devolver este perfil\.$/),
    ).toBeVisible();
    getCallerCapabilities.mockResolvedValue(callerCapabilitiesFixture());
    await press(user, dialog, m.person_access_drop());

    await waitFor(() =>
      expect(changeMinistryAccess).toHaveBeenCalledWith('mem-1', 'mm-worship', {
        accessLevel: 'volunteer',
      }),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(/^\/app(\/dashboard)?$/),
    );
  });

  it('doesn’t tell an Owner or Admin dropping Líder that only someone else can give it back', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({ isSelf: true, roles: [ADMIN], givableRoles: [] }, [
        card({ ministryAccessLevel: 'leader', canDropLeadership: true }),
      ]),
    );
    open();

    await user.click(
      within(await line('Worship')).getByRole('button', {
        name: dropName('Líder do ministério em Worship'),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        m.person_access_drop_leader_reversible_description({
          ministry: 'Worship',
        }),
      ),
    ).toBeVisible();
    expect(within(dialog).queryByText(/Só outra pessoa/)).toBeNull();
  });

  it('reads in English', async () => {
    overwriteGetLocale(() => 'en');
    const user = userEvent.setup();
    getPerson.mockResolvedValue(adminDetail({ isSelf: true }));
    open();

    await user.click(
      within(await line('Church')).getByRole('button', {
        name: 'Drop Administrator',
      }),
    );
    expect(await screen.findByText('Drop Administrator?')).toBeVisible();
  });
});

describe('the page around the tab', () => {
  it('drops the breadcrumb name when a refetch of the detail is refused', async () => {
    let refused = false;
    getPerson.mockImplementation(async () => {
      if (refused) throw refusal(403, 'FORBIDDEN');
      return detail();
    });
    const { queryClient } = open();
    await waitFor(() =>
      expect(screen.getByTestId('crumbs')).toHaveTextContent(NAME),
    );

    refused = true;
    await queryClient.invalidateQueries({ queryKey: ['people'] });

    await waitFor(() =>
      expect(screen.getByTestId('crumbs')).not.toHaveTextContent(NAME),
    );
  });
});
