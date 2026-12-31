import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetPerson200,
  GetPerson200MinistriesItem,
} from '@/infrastructure/api/churchAPI.schemas';
import {
  CALLER_MEMBER_ID,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const getPerson = vi.fn();
const grantAccessRole = vi.fn();
const revokeAccessRole = vi.fn();
const changeMinistryAccess = vi.fn();
const startOwnershipTransfer = vi.fn();
const cancelOwnershipTransfer = vi.fn();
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
    startOwnershipTransfer: (...args: unknown[]) =>
      startOwnershipTransfer(...args),
    cancelOwnershipTransfer: (...args: unknown[]) =>
      cancelOwnershipTransfer(...args),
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
const worship = { name: NAME, ministry: 'Worship' };
const ADMIN = { role: 'admin', since: null, canTakeAway: true };
const OWNER = { role: 'owner', since: null, canTakeAway: false };

function card(
  overrides: Partial<GetPerson200MinistriesItem> = {},
): GetPerson200MinistriesItem {
  return {
    membershipId: 'mm-worship',
    ministryId: 'm-worship',
    ministryName: 'Worship',
    ministryAccessLevel: 'volunteer',
    isLastLeader: false,
    leaderSince: null,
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

interface AskToTakeLeadInput {
  user: User;
  /** A yes/no box, or the form while a Role must be chosen. */
  asked: 'alertdialog' | 'dialog';
}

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
          roles: [ADMIN, { role: 'finance', since: null, canTakeAway: false }],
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
    ).toEqual(['Tornar líder em Kids']);
    // Under the table, with what each role allows: the roles come first.
    const table = await rolesTable();
    expect(
      table.compareDocumentPosition(screen.getByText(m.person_access_note())),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('takes a Voluntário out of the Ministry from the chip, but never a leader', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({}, [
        card({ canEndMembership: true }),
        card({
          membershipId: 'mm-kids',
          ministryId: 'm-kids',
          ministryName: 'Kids',
          ministryAccessLevel: 'leader',
          canEndMembership: true,
        }),
      ]),
    );
    open();

    const inKids = m.person_access_role_in({
      role: 'Voluntário',
      ministry: 'Kids',
    });
    expect(
      within(await line('Kids')).queryByRole('button', {
        name: takeName(inKids),
      }),
    ).not.toBeInTheDocument();
    const inWorship = m.person_access_role_in({
      role: 'Voluntário',
      ministry: 'Worship',
    });
    await user.click(
      within(await line('Worship')).getByRole('button', {
        name: takeName(inWorship),
      }),
    );
    expect(
      await screen.findByRole('dialog', {
        name: m.people_remove_from_ministry_title(worship),
      }),
    ).toBeVisible();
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
    expect(await line()).toHaveTextContent(m.access_role_member());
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
      note: 'Para passar a igreja a outra pessoa, abra a página dela em Pessoas e use Tornar Responsável.',
    },
    {
      locale: 'pt-BR',
      reader: 'an Admin',
      isSelf: false,
      owner: 'Responsável',
      note: 'Só o Responsável pode tornar outra pessoa Responsável.',
    },
    {
      locale: 'en',
      reader: 'the Owner',
      isSelf: true,
      owner: 'Owner',
      note: 'To hand the Church to someone else, open their page in People and use Make Owner.',
    },
    {
      locale: 'en',
      reader: 'an Admin',
      isSelf: false,
      owner: 'Owner',
      note: 'Only the Owner can make someone else the Owner.',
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
    // Only the Owner has somebody to go and find there.
    expect(
      screen
        .queryAllByRole('link', { name: m.person_access_open_people() })
        .map((link) => link.getAttribute('href')),
    ).toEqual(isSelf ? ['/app/people'] : []);
    expect(
      within(church).queryByText(m.access_role_admin()),
    ).not.toBeInTheDocument();
    expect(within(church).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('what each role held allows', () => {
  const said = async () => {
    await line();
    return screen
      .queryAllByRole('listitem')
      .map((item) => item.textContent)
      .filter((text) => text?.includes(':'));
  };

  it('is one line per role, in Dar perfil’s words, a leader’s once', async () => {
    getPerson.mockResolvedValue(
      detail(
        {
          roles: [ADMIN, { role: 'finance', since: null, canTakeAway: false }],
        },
        [
          card({ ministryAccessLevel: 'leader' }),
          card({
            membershipId: 'mm-kids',
            ministryId: 'm-kids',
            ministryName: 'Kids',
            ministryAccessLevel: 'leader',
          }),
        ],
      ),
    );
    open();

    expect(await said()).toEqual([
      // Somebody with Financeiro sees the bills, so Administrador doesn't deny it.
      `Administrador: ${m.access_role_admin_allows_with_finance()}`,
      `Financeiro: ${m.access_role_finance_allows()}`,
      `Líder do ministério: ${m.access_role_leader_allows()}`,
      `Voluntário: ${m.access_role_volunteer_allows()}`,
    ]);
  });

  it('says it of the Owner and an Administrador, and of a Membro', async () => {
    getPerson.mockResolvedValue(detail({ isOwner: true, roles: [OWNER] }));
    const { unmount } = open();
    expect(await said()).toEqual([
      `Responsável: ${m.access_role_owner_allows()}`,
    ]);
    unmount();

    getPerson.mockResolvedValue(adminDetail());
    const { unmount: closeAdmin } = open();
    expect(await said()).toEqual([
      `Administrador: ${m.access_role_admin_allows()}`,
    ]);
    closeAdmin();

    getPerson.mockResolvedValue(detail());
    open();
    expect(await said()).toEqual([`Membro: ${m.access_role_member_allows()}`]);
  });

  it('promises a Voluntário no schedule while Scheduling is off', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ isChurchAdmin: true, schedulingOff: true }),
    );
    getPerson.mockResolvedValue(detail({}, [card()]));
    open();
    await waitFor(async () =>
      expect(await said()).toEqual([
        `Membro: ${m.access_role_member_allows()}`,
        `Voluntário: ${m.access_role_volunteer_allows_scheduling_off()}`,
      ]),
    );
  });
});

describe('since when each role is held', () => {
  const SINCE = '2026-03-02T12:30:00.000Z';
  const LATER = '2026-11-20T12:30:00.000Z';
  const sinceOf = async (place?: string) =>
    within(await line(place))
      .getAllByRole('gridcell')
      .at(-1);

  it('shows the day a role was given, and a dash for one nobody gave or knows', async () => {
    getPerson.mockResolvedValue(
      detail({ roles: [{ ...ADMIN, since: SINCE }] }, [
        card({ ministryAccessLevel: 'leader', leaderSince: LATER }),
        card({
          membershipId: 'mm-kids',
          ministryId: 'm-kids',
          ministryName: 'Kids',
        }),
      ]),
    );
    open();

    expect(await sinceOf()).toHaveTextContent(/^02\/03\/2026$/);
    expect(await sinceOf('Worship')).toHaveTextContent(/^20\/11\/2026$/);
    expect(await sinceOf('Kids')).toHaveTextContent(/^—$/);
  });

  it('names the roles beside their days when the Church has two', async () => {
    getPerson.mockResolvedValue(
      detail({
        roles: [
          { ...ADMIN, since: SINCE },
          { role: 'finance', since: LATER, canTakeAway: false },
        ],
      }),
    );
    open();

    expect(await sinceOf()).toHaveTextContent(
      'Administrador 02/03/2026Financeiro 20/11/2026',
    );
    const phone = screen.getByTestId('person-access-mobile-list');
    expect(phone).toHaveTextContent('Administrador desde 02/03/2026');
    expect(phone).toHaveTextContent('Financeiro desde 20/11/2026');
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
    // "Igreja" sat on two of the three cards; only the tag that tells one apart stays.
    expect(
      within(first).queryByText(m.access_role_module_core()),
    ).not.toBeInTheDocument();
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
    // Nothing to say about where for a Church-wide role.
    expect(within(dialog).queryByText('Onde')).not.toBeInTheDocument();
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

  it('tags Financeiro with the menu’s name for it, Faturamento', async () => {
    getPerson.mockResolvedValue(detail());
    open();

    const dialog = await openGive(userEvent.setup());

    expect(within(dialog).getByText('Faturamento')).toBeVisible();
    expect(within(dialog).queryByText('Cobrança')).not.toBeInTheDocument();
  });

  it.each([
    {
      isSelf: true,
      reason: 'Para ser líder, você precisa primeiro estar em um ministério.',
    },
    {
      isSelf: false,
      reason:
        'Para ser líder, a pessoa precisa primeiro estar em um ministério.',
    },
  ])('says who needs a Ministry before leading (self: $isSelf)', async ({
    isSelf,
    reason,
  }) => {
    getPerson.mockResolvedValue(detail({ isSelf }));
    open();

    const dialog = await openGive(userEvent.setup());

    expect(role(dialog, 'Líder do ministério')).toHaveAccessibleDescription(
      expect.stringContaining(reason),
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

  it('says there is nothing to give, with only a way out', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({ isOwner: true, roles: [OWNER], givableRoles: [] }, [
        card({ ministryAccessLevel: 'leader' }),
      ]),
    );
    open();

    const dialog = await openGive(user);
    expect(dialog).toHaveAccessibleDescription(m.person_access_give_nothing());
    expect(
      within(dialog).queryByRole('button', { name: m.person_access_give() }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: m.people_access_cancel() }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getAllByRole('button', { name: m.shell_close() }).length,
    ).toBeGreaterThan(0);
    expect(within(dialog).getAllByRole('radio')).toHaveLength(3);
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
    expect(within(dialog).queryByText('Onde')).not.toBeInTheDocument();
    await user.click(role(dialog, 'Líder do ministério'));
    // The choice stays where the reader left it; where it applies comes below.
    expect(role(dialog, 'Líder do ministério')).toHaveFocus();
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

    const level = await screen.findByRole('alertdialog', {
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

  it('asks no "Onde" of somebody in one Ministry only', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail({}, [card()]));
    open();

    const dialog = await openGive(user);
    await user.click(role(dialog, 'Líder do ministério'));
    expect(within(dialog).queryByText('Onde')).not.toBeInTheDocument();
    await press(user, dialog, m.person_access_give_continue());

    expect(
      await screen.findByRole('alertdialog', {
        name: m.people_make_leader_title(worship),
      }),
    ).toBeVisible();
  });

  it('goes from a Ministry’s Tornar líder straight to the confirmation', async () => {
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
    const button = within(await line('Kids')).getByRole('button', {
      name: 'Tornar líder em Kids',
    });
    expect(button).toHaveTextContent(/^Tornar líder$/);
    await user.click(button);

    expect(
      await screen.findByRole('alertdialog', {
        name: 'Tornar Ana Souza líder de Kids?',
      }),
    ).toBeVisible();
    expect(changeMinistryAccess).not.toHaveBeenCalled();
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
      within(first).getByText('Tirar o perfil Administrador de Ana Souza?'),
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
      expect(await line()).toHaveTextContent(m.access_role_member()),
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
        'O Responsável só muda por uma passagem de posse.',
      ),
    );
    expect(await within(await line()).findByText('Responsável')).toBeVisible();
    expect(
      screen.getByText(
        'Só o Responsável pode tornar outra pessoa Responsável.',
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

  /** Presses the × beside Líder do ministério on somebody else's Worship line. */
  async function askToTakeLead({ user, asked }: AskToTakeLeadInput) {
    await user.click(
      within(await line('Worship')).getByRole('button', {
        name: takeName('Líder do ministério em Worship'),
      }),
    );
    return screen.findByRole(asked);
  }

  it.each([
    {
      scheduling: 'on',
      description:
        'Ana Souza deixa de montar as escalas e de cuidar das pessoas de Worship. Continua no ministério, com as mesmas funções e escalas.',
    },
    {
      scheduling: 'off',
      description:
        'Ana Souza deixa de cuidar das pessoas de Worship. Continua no ministério, com as mesmas funções.',
    },
  ])('asks to take Líder away in the words and red of the other roles, Scheduling $scheduling', async ({
    scheduling,
    description,
  }) => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({
        isChurchAdmin: true,
        schedulingOff: scheduling === 'off',
      }),
    );
    getPerson.mockResolvedValue(
      detail({}, [card({ ministryAccessLevel: 'leader', isLastLeader: true })]),
    );
    open();

    const dialog = await askToTakeLead({
      user: userEvent.setup(),
      asked: 'alertdialog',
    });

    expect(dialog).toHaveAccessibleName(
      'Tirar o perfil Líder do ministério em Worship de Ana Souza?',
    );
    await waitFor(() =>
      expect(dialog).toHaveAccessibleDescription(description),
    );
    expect(
      within(dialog).getByText(m.people_last_leader_warning(worship)),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('button', { name: 'Tirar perfil' }),
    ).toHaveClass('text-destructive');
  });

  it('takes Líder from the small box, and says there that it failed', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({}, [card({ ministryAccessLevel: 'leader' })]),
    );
    changeMinistryAccess.mockRejectedValueOnce(new Error('network'));
    changeMinistryAccess.mockResolvedValueOnce({ changed: true });
    open();

    const box = await askToTakeLead({ user, asked: 'alertdialog' });
    await press(user, box, m.person_access_take_confirm());
    expect(await within(box).findByRole('alert')).toHaveTextContent(
      m.people_ministry_access_failed(),
    );

    await press(user, box, m.person_access_take_confirm());
    await waitFor(() =>
      expect(changeMinistryAccess).toHaveBeenLastCalledWith(
        'mem-1',
        'mm-worship',
        { accessLevel: 'volunteer' },
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
  });

  it('turns into the form when the server asks for a Role the stale page had', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({}, [card({ ministryAccessLevel: 'leader' })]),
    );
    changeMinistryAccess.mockRejectedValue(
      refusal(422, 'MINISTRY_ROLE_REQUIRED'),
    );
    open();

    const box = await askToTakeLead({ user, asked: 'alertdialog' });
    await press(user, box, m.person_access_take_confirm());

    const form = await screen.findByRole('dialog');
    expect(
      await within(form).findByRole('checkbox', { name: 'Singer' }),
    ).toBeVisible();
    expect(
      within(form).getByText(m.error_ministry_role_required()),
    ).toBeVisible();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('takes Líder through the change-level dialog, Roles step included, without promising the same Roles', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({}, [card({ ministryAccessLevel: 'leader', roles: [] })]),
    );
    changeMinistryAccess.mockResolvedValue({ changed: true });
    open();

    const dialog = await askToTakeLead({ user, asked: 'dialog' });
    expect(dialog).toHaveAccessibleDescription(
      'Ana Souza deixa de montar as escalas e de cuidar das pessoas de Worship. Continua no ministério como voluntário.',
    );
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );
    await press(user, dialog, m.person_access_take_confirm());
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
    expect(
      within(dialog).getByText('Largar o perfil Administrador?'),
    ).toBeVisible();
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
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Largar o perfil Líder do ministério em Worship?',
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
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(
        m.person_access_drop_leader_reversible_description({
          ministry: 'Worship',
        }),
      ),
    ).toBeVisible();
    expect(within(dialog).queryByText(/Só outra pessoa/)).toBeNull();
  });

  it.each([
    {
      locale: 'pt-BR',
      isOwner: true,
      who: 'the Owner',
      says: 'Nada muda enquanto você for Responsável, porque o Responsável já vê as faturas da igreja.',
    },
    {
      locale: 'en',
      isOwner: true,
      who: 'the Owner',
      says: "Nothing changes while you're the Owner, because the Owner already sees the Church's bills.",
    },
    {
      locale: 'pt-BR',
      isOwner: false,
      who: 'anyone else',
      says: 'Você deixa de ver as faturas da igreja. Seus outros perfis continuam. Só outra pessoa pode devolver este perfil.',
    },
    {
      locale: 'en',
      isOwner: false,
      who: 'anyone else',
      says: "You no longer see the Church's bills. Your other roles stay. Only someone else can give this role back.",
    },
  ] as const)('tells $who dropping Financeiro what changes for them, in $locale', async ({
    locale,
    isOwner,
    says,
  }) => {
    overwriteGetLocale(() => locale);
    const user = userEvent.setup();
    getPerson.mockResolvedValue(
      detail({
        isOwner,
        isSelf: true,
        roles: [
          isOwner ? OWNER : ADMIN,
          { role: 'finance', since: null, canTakeAway: true },
        ],
      }),
    );
    open();

    const dialog = await askToTake(user, dropName(m.access_role_finance()));

    expect(within(dialog).getByText(says)).toBeVisible();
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
    expect(
      await screen.findByText('Drop the Administrator role?'),
    ).toBeVisible();
  });
});

const TRANSFER_ID = 'transfer-1';
/** 12:00 UTC: 09:00 in São Paulo, the Church's zone in these tests. */
const EFFECTIVE_AT = '2026-12-21T12:00:00.000Z';
const WHEN = '21/12/2026 09:00';

type Transfer = ChurchAccess['ownershipTransfer'];

const pendingTransfer = (
  overrides: Partial<NonNullable<Transfer['pending']>> = {},
): NonNullable<Transfer['pending']> => ({
  id: TRANSFER_ID,
  receiver: { memberId: 'mem-1', name: NAME },
  effectiveAt: EFFECTIVE_AT,
  canCancel: true,
  ...overrides,
});

const canStart: Transfer = {
  pending: null,
  start: { canStart: true, waitHours: 24 },
};
/** The receiver's page as the Owner reads it while the transfer waits. */
const waiting: Transfer = {
  pending: pendingTransfer(),
  start: { canStart: false, waitHours: 24 },
};

/** The Owner's own page, handing over to somebody else. */
const ownPage = (pending: Transfer['pending']) =>
  detail({
    isOwner: true,
    isSelf: true,
    roles: [OWNER],
    ownershipTransfer: { pending, start: null },
  });
const toNina = pendingTransfer({
  receiver: { memberId: 'mem-nina', name: 'Nina Novaes' },
});

const openInSaoPaulo = () =>
  renderRoute({
    initialPath: '/app/people/mem-1/access',
    churchTimezone: 'America/Sao_Paulo',
  });

const transferButton = () =>
  screen.findByRole('button', { name: 'Tornar Responsável' });
const cancelButton = (name = NAME) =>
  screen.findByRole('button', { name: `Cancelar passagem para ${name}` });

async function askToTransfer(user: User) {
  await user.click(await transferButton());
  const dialog = await screen.findByRole('dialog');
  await waitForDialogFocus();
  return dialog;
}

const tab = () =>
  screen.findByRole('region', { name: m.person_access_title() });

describe('Tornar Responsável', () => {
  it('is only for who the server says may start one', async () => {
    getPerson.mockResolvedValue(detail());
    openInSaoPaulo();

    await line();
    expect(
      screen.queryByRole('button', { name: 'Tornar Responsável' }),
    ).not.toBeInTheDocument();
  });

  it('says what changes for both and about when, then shows the time the server answered', async () => {
    const user = userEvent.setup();
    setTestClock({ instant: parseInstant({ value: '2026-12-20T11:30:00Z' }) });
    let started = false;
    getPerson.mockImplementation(async () =>
      detail({ ownershipTransfer: started ? waiting : canStart }),
    );
    startOwnershipTransfer.mockImplementation(async () => {
      started = true;
      return { id: TRANSFER_ID, memberId: 'mem-1', effectiveAt: EFFECTIVE_AT };
    });
    openInSaoPaulo();

    const dialog = await askToTransfer(user);
    expect(dialog).toHaveAccessibleName('Tornar Ana Souza Responsável?');
    expect(dialog).toHaveAccessibleDescription(
      'Vale por volta de 21/12/2026 08:30. Até lá, nada muda e você pode cancelar.',
    );
    const linesFor = (name: string) =>
      within(within(dialog).getByRole('list', { name }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    expect(linesFor(NAME)).toEqual([
      'Passa a ser Responsável: cuida da igreja inteira, vê as faturas e pode passar a igreja a outra pessoa.',
      'Os outros perfis continuam.',
    ]);
    expect(linesFor('Você')).toEqual([
      'Deixa de ser Responsável e passa a ser Administrador. Os outros perfis continuam.',
      'Deixa de ver as faturas, a não ser que já tenha o perfil Financeiro. Depois, só o novo Responsável pode dar esse perfil.',
      'Só volta a ser Responsável se passarem a igreja de volta para você.',
    ]);
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(startOwnershipTransfer).not.toHaveBeenCalled();

    await press(user, dialog, 'Tornar Responsável');

    expect(
      await within(await tab()).findByText(
        `Ana Souza passa a ser Responsável em ${WHEN}.`,
      ),
    ).toBeVisible();
    expect(startOwnershipTransfer).toHaveBeenCalledExactlyOnceWith('mem-1');
    expect(toastSuccess).toHaveBeenCalledWith(
      `Ana Souza passa a ser Responsável em ${WHEN}.`,
    );
    expect(await cancelButton()).toHaveTextContent(/^Cancelar passagem$/);
    expect(await transferButton()).toBeDisabled();
    // The button that opened the dialog is off now: the reader stays in the tab.
    await waitFor(async () => expect(await tab()).toHaveFocus());
  });

  it('tells the Owner that Responsável takes the place of an Admin’s role', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(adminDetail({ ownershipTransfer: canStart }));
    openInSaoPaulo();

    const dialog = await askToTransfer(user);

    expect(
      within(dialog).getByText(
        'Responsável entra no lugar de Administrador. Os outros perfis continuam.',
      ),
    ).toBeVisible();
  });

  it('starts and leaves by the keyboard alone', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail({ ownershipTransfer: canStart }));
    startOwnershipTransfer.mockResolvedValue({ effectiveAt: EFFECTIVE_AT });
    openInSaoPaulo();

    (await transferButton()).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog');
    await waitForDialogFocus();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await waitFor(async () => expect(await transferButton()).toHaveFocus());
    expect(startOwnershipTransfer).not.toHaveBeenCalled();
  });

  it('is off while another one waits, and says why', async () => {
    getPerson.mockResolvedValue(
      detail({
        ownershipTransfer: {
          pending: null,
          start: { canStart: false, waitHours: 24 },
        },
      }),
    );
    openInSaoPaulo();

    const button = await transferButton();
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      'Já há uma passagem em andamento. Para escolher outra pessoa, cancele antes a atual. Ver a passagem',
    );
    expect(
      screen.getByRole('link', { name: 'Ver a passagem' }),
    ).toHaveAttribute('href', `/app/people/${CALLER_MEMBER_ID}/access`);
  });

  it('has a line of its own below the roles, and none for who may not start one', async () => {
    getPerson.mockResolvedValue(detail({ ownershipTransfer: canStart }));
    const { unmount } = openInSaoPaulo();

    const title = await screen.findByRole('heading', {
      name: 'Responsável pela igreja',
    });
    expect(
      screen.getByText('Só você pode passar essa responsabilidade a Ana.'),
    ).toBeVisible();
    expect(
      (await line()).compareDocumentPosition(title) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    unmount();

    getPerson.mockResolvedValue(detail());
    openInSaoPaulo();
    await line();
    expect(screen.queryByText('Responsável pela igreja')).toBeNull();
  });

  it.each([
    [
      409,
      'OWNERSHIP_TRANSFER_PENDING',
      'Esta Igreja já tem uma passagem de posse em andamento. Cancele-a antes de começar outra.',
    ],
    [403, 'FORBIDDEN', m.error_forbidden()],
  ])('explains a stale %i, closes, and reads the person again', async (status, code, message) => {
    const user = userEvent.setup();
    let stale = true;
    getPerson.mockImplementation(async () =>
      stale ? detail({ ownershipTransfer: canStart }) : adminDetail(),
    );
    startOwnershipTransfer.mockImplementation(async () => {
      stale = false;
      throw refusal(status, code);
    });
    openInSaoPaulo();

    await press(user, await askToTransfer(user), 'Tornar Responsável');

    await waitFor(() => expect(toastError).toHaveBeenCalledWith(message));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(
      await within(await line()).findByText('Administrador'),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Tornar Responsável' }),
    ).not.toBeInTheDocument();
  });

  it('stays open with the reason after an unexpected error', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail({ ownershipTransfer: canStart }));
    startOwnershipTransfer.mockRejectedValue(new Error('offline'));
    openInSaoPaulo();

    const dialog = await askToTransfer(user);
    await press(user, dialog, 'Tornar Responsável');

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      m.people_access_failed(),
    );
    expect(
      within(dialog).getByRole('button', { name: 'Tornar Responsável' }),
    ).toBeEnabled();
  });
});

describe('while an Ownership Transfer waits', () => {
  it('shows an Admin both tabs without Cancelar', async () => {
    getPerson.mockResolvedValue(
      detail({
        ownershipTransfer: {
          pending: pendingTransfer({ canCancel: false }),
          start: null,
        },
      }),
    );
    const { unmount } = openInSaoPaulo();
    const says = `Ana Souza passa a ser Responsável em ${WHEN}.`;
    expect(await screen.findByText(says)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Cancelar/ })).toBeNull();
    unmount();

    getPerson.mockResolvedValue(
      detail({
        isOwner: true,
        roles: [OWNER],
        ownershipTransfer: {
          pending: { ...toNina, canCancel: false },
          start: null,
        },
      }),
    );
    openInSaoPaulo();
    expect(
      await screen.findByText(
        `Nina Novaes passa a ser Responsável em ${WHEN}.`,
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Cancelar/ })).toBeNull();
  });

  it.each([
    ['pt-BR', `Você passa a ser Responsável em ${WHEN}.`],
    ['en', `You become the Owner on ${WHEN}.`],
  ] as const)('speaks to the receiver on their own tab, in %s', async (locale, says) => {
    overwriteGetLocale(() => locale);
    getPerson.mockResolvedValue(
      adminDetail({
        isSelf: true,
        ownershipTransfer: {
          pending: pendingTransfer({ canCancel: false }),
          start: null,
        },
      }),
    );
    openInSaoPaulo();

    expect(await screen.findByText(says)).toBeVisible();
  });

  it('lets the Owner cancel from their own tab, and keeps the reader there', async () => {
    const user = userEvent.setup();
    let cancelled = false;
    getPerson.mockImplementation(async () =>
      ownPage(cancelled ? null : toNina),
    );
    cancelOwnershipTransfer.mockImplementation(async () => {
      cancelled = true;
    });
    openInSaoPaulo();

    (await cancelButton('Nina Novaes')).focus();
    await user.keyboard('{Enter}');

    await waitFor(() =>
      expect(screen.queryByText(/passa a ser Responsável em/)).toBeNull(),
    );
    expect(cancelOwnershipTransfer).toHaveBeenCalledExactlyOnceWith(
      'mem-nina',
      TRANSFER_ID,
    );
    expect(toastSuccess).toHaveBeenCalledWith(
      'Passagem para Nina Novaes cancelada.',
    );
    await waitFor(async () => expect(await tab()).toHaveFocus());
  });

  it.each([
    [403, 'FORBIDDEN'],
    [409, 'OWNERSHIP_TRANSFER_NOT_PENDING'],
  ])('after a %i on Cancelar, says it took effect when the receiver is Responsável now', async (status, code) => {
    const user = userEvent.setup();
    let completed = false;
    getPerson.mockImplementation(async (id: string) => {
      if (!completed) return ownPage(toNina);
      return id === 'mem-nina'
        ? detail({ isOwner: true, roles: [OWNER] })
        : adminDetail({ isSelf: true });
    });
    cancelOwnershipTransfer.mockImplementation(async () => {
      completed = true;
      throw refusal(status, code);
    });
    openInSaoPaulo();

    await user.click(await cancelButton('Nina Novaes'));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledExactlyOnceWith(
        'Não deu para cancelar: Nina Novaes já é Responsável.',
      ),
    );
    expect(
      await within(await line()).findByText('Administrador'),
    ).toBeVisible();
    expect(screen.queryByText(/passa a ser Responsável em/)).toBeNull();
  });

  it.each([
    [403, 'FORBIDDEN', m.error_forbidden()],
    [
      409,
      'OWNERSHIP_TRANSFER_NOT_PENDING',
      'Esta passagem de posse já foi concluída ou cancelada.',
    ],
  ])('after a %i on Cancelar, gives the normal refusal when the receiver isn’t Responsável', async (status, code, message) => {
    const user = userEvent.setup();
    let stale = true;
    getPerson.mockImplementation(async () =>
      detail({ ownershipTransfer: stale ? waiting : canStart }),
    );
    cancelOwnershipTransfer.mockImplementation(async () => {
      stale = false;
      throw refusal(status, code);
    });
    openInSaoPaulo();

    await user.click(await cancelButton());

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledExactlyOnceWith(message),
    );
    await waitFor(async () => expect(await transferButton()).toBeEnabled());
    expect(screen.queryByText(/passa a ser Responsável em/)).toBeNull();
  });

  it('keeps Cancelar after an unexpected error', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail({ ownershipTransfer: waiting }));
    cancelOwnershipTransfer.mockRejectedValue(new Error('offline'));
    openInSaoPaulo();

    await user.click(await cancelButton());

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(m.people_access_failed()),
    );
    await waitFor(async () => expect(await cancelButton()).toBeEnabled());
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
