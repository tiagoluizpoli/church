import { m } from '@church/i18n/messages';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CycleOpenAction } from '@/features/core/calendar/components/planning-admin/cycle-open-dialog';
import { MinistryArchive } from '@/features/core/ministries/components/ministry-archive';
import { MinistryRoles } from '@/features/core/ministries/components/ministry-roles';
import { SectorRegistry } from '@/features/core/ministries/components/sector-registry';
import { ChangeMinistryAccessDialog } from '@/features/core/people/components/change-ministry-access-dialog';
import { EditRolesDialog } from '@/features/core/people/components/edit-roles-dialog';
import { RemoveFromMinistryDialog } from '@/features/core/people/components/remove-from-ministry-dialog';
import { AccessReadsProvider } from '@/shared/components/access-reads';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';
import { callerCapabilitiesState } from '@/tests/setup/caller-capabilities';
import { renderWithProviders } from '@/tests/setup/render';
import { chooseRowAction } from '@/tests/setup/row-actions-menu';

type Persona = Parameters<typeof callerCapabilitiesState>[0];

const caller = vi.hoisted(() => ({ state: {} as object }));
const admin = vi.hoisted(() => ({
  getCycleOpenSummary: vi.fn(),
  openCycle: vi.fn(),
  archiveMinistry: vi.fn(),
  archiveMinistryRole: vi.fn(),
  archiveSector: vi.fn(),
  listMinistryRoles: vi.fn(),
  listSectors: vi.fn(),
}));
const people = vi.hoisted(() => ({
  endMinistryMembership: vi.fn(),
  setMinistryRoles: vi.fn(),
  changeMinistryAccess: vi.fn(),
}));

vi.mock('@/utils/api-instances', () => ({
  adminApi: admin,
  peopleApi: people,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/hooks/use-caller-capabilities', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/hooks/use-caller-capabilities')
  >()),
  useCallerCapabilities: () => callerCapabilitiesState(caller.state),
}));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => vi.fn(),
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

const ADMIN: Persona = { isChurchAdmin: true, schedulingOff: true };
const LEADER: Persona = { leadsMinistries: true, schedulingOff: true };
const WAITING = /esper[ea]/i;

const refusal = (data: object) =>
  new AxiosError('refused', '409', undefined, undefined, {
    status: 409,
    data: { message: 'texto do servidor', ...data },
  } as AxiosResponse);

function render(ui: ReactElement) {
  renderWithProviders(
    <CallerCapabilitiesScopeProvider churchId={DEFAULT_CHURCH_ID} userId="u1">
      <AccessReadsProvider reads={[]}>{ui}</AccessReadsProvider>
    </CallerCapabilitiesScopeProvider>,
  );
  return userEvent.setup();
}

const click = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(await screen.findByRole('button', { name }));

/** The refusal's lines, as read. */
async function refusalLines() {
  const alert = await screen.findByRole('alert');
  // No way into Scheduling while it is off: at most the one to Módulos.
  for (const link of within(alert).queryAllByRole('link')) {
    expect(link).toHaveAttribute('href', '/app/modules');
    expect(link).toHaveAccessibleName('Abrir Módulos');
  }
  return [...alert.querySelectorAll('[data-slot="alert-title"], p, li')].map(
    (line) => line.textContent,
  );
}

const ASK_ADMIN =
  'Se precisar, peça a um administrador da igreja para ligar a Escala de voluntários.';
/** Its last words are the link. */
const TURN_ON =
  'Se precisar, você pode ligar a Escala de voluntários. Abrir Módulos';

beforeEach(() => {
  vi.resetAllMocks();
  caller.state = ADMIN as object;
  admin.getCycleOpenSummary.mockResolvedValue({
    eventCount: 1,
    prefilledMinistryCount: 0,
  });
  admin.listMinistryRoles.mockResolvedValue({
    roles: [{ id: 'r-1', name: 'Baixo' }],
  });
  admin.listSectors.mockResolvedValue({
    sectors: [{ id: 's-1', name: 'Palco' }],
  });
});

describe('opening a Draft that already has Shifts', () => {
  const DRAFT = refusal({ error: 'DRAFT_STAFFING_RECONCILIATION_REQUIRED' });

  it.each([
    [
      'its summary',
      () => admin.getCycleOpenSummary.mockRejectedValue(DRAFT),
      async () => {},
    ],
    [
      'the opening',
      () => admin.openCycle.mockRejectedValue(DRAFT),
      async (user: ReturnType<typeof userEvent.setup>) => {
        await screen.findByText(m.cycle_open_events_one());
        await user.click(screen.getByTestId('confirm-cycle-open-button'));
      },
    ],
  ])('says to delete it and create it again when %s is refused, never to turn Scheduling on', async (_, refuse, act) => {
    refuse();
    const user = render(
      <CycleOpenAction cycleId="c-1" cycleName="Outubro" eventCount={1} />,
    );
    await click(user, m.cycle_review_open());
    await act(user);

    expect(await refusalLines()).toEqual([
      'Este ciclo guarda uma preparação antiga e não pode ser aberto. Exclua-o e crie-o de novo, com os eventos.',
    ]);
  });

  it("keeps the server's text while on", async () => {
    caller.state = { isChurchAdmin: true };
    admin.getCycleOpenSummary.mockRejectedValue(DRAFT);
    const user = render(
      <CycleOpenAction cycleId="c-1" cycleName="Outubro" eventCount={1} />,
    );
    await click(user, m.cycle_review_open());

    expect(await refusalLines()).toEqual(['texto do servidor']);
  });
});

describe('a person future Events still count on', () => {
  const assignment = (id: string, roleName: string) => ({
    assignmentId: id,
    eventId: 'e-1',
    eventTitle: 'Culto da manhã',
    eventTimeBlockId: 'b-1',
    shiftId: `s-${id}`,
    shiftStart: '2026-11-15T13:00:00.000Z',
    shiftEnd: '2026-11-15T15:00:00.000Z',
    roleId: `r-${id}`,
    roleName,
    sectorId: 'sec-1',
    sectorName: 'Palco',
    ministryId: 'ministry-1',
    cycleId: 'c-11',
  });
  const BLOCKED = refusal({
    error: 'UPCOMING_ASSIGNMENTS',
    // The same Event twice is one line.
    assignments: [assignment('1', 'Baixo'), assignment('2', 'Vocal')],
  });
  const EVENT = 'Culto da manhã · 15/11/2026 13:00 – 15:00';
  const SWAP =
    'Com a Escala de voluntários ligada, também dá para trocar quem serve neles.';
  const ADMIN_WAYS =
    'Espere esses eventos terminarem. Se algum não vai acontecer, cancele-o.';
  const LEADER_WAYS =
    'Espere esses eventos terminarem. Se algum não vai acontecer, peça a um administrador da igreja para cancelá-lo.';
  const props = {
    memberId: 'u-ana',
    personName: 'Ana',
    open: true,
    isSelf: false,
    onOpenChange: vi.fn(),
    card: {
      membershipId: 'mm-1',
      ministryId: 'ministry-1',
      ministryName: 'Louvor',
      ministryAccessLevel: 'leader' as const,
      isLastLeader: false,
      leaderSince: null,
      roles: [{ id: 'r-1', name: 'Baixo', archived: false }],
      canEditRoles: true,
      canChangeMinistryAccess: true,
      canEndMembership: true,
      canDropLeadership: false,
    },
  };
  const ROLE_TITLE =
    'Estes eventos ainda precisam de uma função que você tirou';
  const DIALOGS = [
    [
      'removing them',
      () => people.endMinistryMembership.mockRejectedValue(BLOCKED),
      <RemoveFromMinistryDialog key="remove" {...props} />,
      () => m.people_remove_from_ministry_confirm(),
      'Estes eventos ainda contam com Ana neste ministério',
    ],
    [
      'changing their Roles',
      () => people.setMinistryRoles.mockRejectedValue(BLOCKED),
      <EditRolesDialog key="roles" {...props} />,
      () => m.people_roles_save(),
      ROLE_TITLE,
    ],
    [
      'changing their level',
      () => people.changeMinistryAccess.mockRejectedValue(BLOCKED),
      <ChangeMinistryAccessDialog key="level" {...props} />,
      () => m.people_make_volunteer(),
      ROLE_TITLE,
    ],
  ] as const;

  it.each(
    DIALOGS,
  )('names the Events, their dates and the ways out on %s, for an Admin', async (_, refuse, ui, action, title) => {
    refuse();
    const user = render(ui);
    await click(user, action());

    expect(await refusalLines()).toEqual([
      title,
      EVENT,
      ADMIN_WAYS,
      SWAP,
      TURN_ON,
    ]);
  });

  it.each(
    DIALOGS.slice(0, 2),
  )('tells a leader to ask for the cancellation on %s', async (_, refuse, ui, action, title) => {
    caller.state = LEADER as object;
    refuse();
    const user = render(ui);
    await click(user, action());

    expect(await refusalLines()).toEqual([
      title,
      EVENT,
      LEADER_WAYS,
      SWAP,
      ASK_ADMIN,
    ]);
  });
});

describe('archiving something in use', () => {
  const ministry = { ministryId: 'ministry-1', ministryName: 'Louvor' };
  const requirement = (eventTimeBlockId: string, cycleId = 'c-11') => ({
    kind: 'requirement',
    ...ministry,
    cycleId,
    cycleName: cycleId === 'c-11' ? 'Novembro' : 'Dezembro',
    eventId: 'e-1',
    eventTimeBlockId,
  });
  const usualSetup = {
    kind: 'usual_setup',
    ...ministry,
    templateTimeBlockId: 't-1',
  };
  const ITEMS = [
    {
      item: 'Role',
      record: 'Baixo',
      refuse: (blockers: object[]) =>
        admin.archiveMinistryRole.mockRejectedValue(
          refusal({ error: 'ROLE_IN_USE', blockers }),
        ),
      ui: <MinistryRoles key="role" ministryId="ministry-1" />,
      action: () => m.ministry_roles_archive(),
      confirm: () => m.ministry_roles_archive_confirm(),
      inEvents:
        'Eventos que ainda não terminaram precisam desta função, nestes ciclos:',
      inUsualSetup:
        'Esta função está nos horários em que o ministério serve. Para arquivá-la, é preciso ligar a Escala de voluntários e tirar a função de lá.',
    },
    {
      item: 'Sector',
      record: 'Palco',
      refuse: (blockers: object[]) =>
        admin.archiveSector.mockRejectedValue(
          refusal({ error: 'SECTOR_IN_USE', blockers }),
        ),
      ui: <SectorRegistry key="sector" ministryId="ministry-1" />,
      action: () => m.sectors_archive(),
      confirm: () => m.sectors_archive_confirm(),
      inEvents:
        'Eventos que ainda não terminaram usam este setor, nestes ciclos:',
      inUsualSetup:
        'Este setor está nos horários em que o ministério serve. Para arquivá-lo, é preciso ligar a Escala de voluntários e tirar o setor de lá.',
    },
  ];
  const CASES = ITEMS.flatMap((item) => [
    { ...item, who: 'an Admin', persona: ADMIN, hint: TURN_ON },
    { ...item, who: 'its leader', persona: LEADER, hint: ASK_ADMIN },
  ]);

  async function archive({
    persona,
    ui,
    record,
    action,
    confirm,
  }: (typeof CASES)[number]) {
    caller.state = persona as object;
    const user = render(ui);
    await screen.findAllByText(record);
    await chooseRowAction({ user, record, action: action() });
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: confirm(),
      }),
    );
  }

  it.each(
    CASES,
  )('offers $who to wait for a $item only future Events use, naming each Cycle once', async (given) => {
    given.refuse([
      requirement('b-1'),
      requirement('b-2'),
      requirement('b-3', 'c-12'),
    ]);
    await archive(given);

    expect(await refusalLines()).toEqual([
      given.inEvents,
      'Novembro',
      'Dezembro',
      'Espere esses eventos terminarem e arquive depois. Com a Escala de voluntários ligada, dá para mudar isso antes.',
      given.hint,
    ]);
  });

  it.each(
    CASES,
  )('never offers $who to wait for a $item in the served times alone', async (given) => {
    given.refuse([usualSetup]);
    await archive(given);

    const lines = await refusalLines();
    expect(lines).toEqual([given.inUsualSetup, given.hint]);
    expect(lines.join(' ')).not.toMatch(WAITING);
  });

  // Spec #1550 section 14: removing the served times' lines alone wouldn't let it through.
  it.each(
    CASES,
  )('offers $who the future-Shift text for a $item in the served times and a future Shift', async (given) => {
    given.refuse([requirement('b-1'), usualSetup]);
    await archive(given);

    expect(await refusalLines()).toEqual([
      given.inEvents,
      'Novembro',
      'Espere esses eventos terminarem e arquive depois. Com a Escala de voluntários ligada, dá para mudar isso antes.',
      given.hint,
    ]);
  });

  it('names the Cycles and the ways out for a Ministry', async () => {
    admin.archiveMinistry.mockRejectedValue(
      refusal({
        error: 'MINISTRY_IN_USE',
        blockers: [
          {
            kind: 'cycle',
            ...ministry,
            cycleId: 'c-11',
            cycleName: 'Novembro',
            held: false,
          },
        ],
      }),
    );
    const user = render(
      <MinistryArchive ministryId="ministry-1" name="Louvor" hasSchedules />,
    );
    await click(user, m.ministry_archive_open());
    await click(user, m.ministry_archive_confirm());

    expect(await refusalLines()).toEqual([
      'Este ministério ainda serve em eventos destes ciclos, que não terminaram:',
      'Novembro',
      'Espere esses eventos terminarem. Se algum não vai acontecer, cancele-o.',
      'Com a Escala de voluntários ligada, também dá para tirar o ministério deles.',
      TURN_ON,
    ]);
  });
});

describe('archiving something only the served times use, while Scheduling is off', () => {
  const removable = [
    { ministryId: 'ministry-1', ministryName: 'Louvor' },
    { ministryId: 'ministry-2', ministryName: 'Recepção' },
  ];
  const ITEMS = [
    {
      item: 'Role',
      record: 'Baixo',
      call: admin.archiveMinistryRole,
      code: 'ROLE_IN_USE',
      ids: ['ministry-1', 'r-1'],
      ui: <MinistryRoles key="role" ministryId="ministry-1" />,
      action: () => m.ministry_roles_archive(),
      confirm: () => m.ministry_roles_archive_confirm(),
      warning:
        'Esta função está nos horários em que estes ministérios servem: Louvor e Recepção. Ao arquivar, ela sai desses horários. Isso não pode ser desfeito.',
    },
    {
      item: 'Sector',
      record: 'Palco',
      call: admin.archiveSector,
      code: 'SECTOR_IN_USE',
      ids: ['ministry-1', 's-1'],
      ui: <SectorRegistry key="sector" ministryId="ministry-1" />,
      action: () => m.sectors_archive(),
      confirm: () => m.sectors_archive_confirm(),
      warning:
        'Este setor está nos horários em que estes ministérios servem: Louvor e Recepção. Ao arquivar, ele sai desses horários. Isso não pode ser desfeito.',
    },
  ];

  async function askToArchive(given: (typeof ITEMS)[number]) {
    given.call.mockRejectedValueOnce(
      refusal({ error: given.code, blockers: [], removable }),
    );
    const user = render(given.ui);
    await screen.findAllByText(given.record);
    await chooseRowAction({
      user,
      record: given.record,
      action: given.action(),
    });
    const dialog = await screen.findByRole('alertdialog');
    await user.click(
      within(dialog).getByRole('button', { name: given.confirm() }),
    );
    return { user, dialog };
  }

  it.each(
    ITEMS,
  )('warns which Ministries lose the $item, then removes and archives', async (given) => {
    const { user, dialog } = await askToArchive(given);
    given.call.mockResolvedValueOnce(undefined);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      given.warning,
    );
    expect(given.call).toHaveBeenLastCalledWith(...given.ids, {
      confirmRemoval: false,
    });
    await user.click(
      within(dialog).getByRole('button', { name: 'Remover e arquivar' }),
    );

    expect(given.call).toHaveBeenCalledTimes(2);
    expect(given.call).toHaveBeenLastCalledWith(...given.ids, {
      confirmRemoval: true,
    });
  });

  it.each(
    ITEMS,
  )('gives the $item warning two buttons of one height', async (given) => {
    const { dialog } = await askToArchive(given);
    await within(dialog).findByRole('alert');
    const heightOf = (name: string) =>
      within(dialog)
        .getByRole('button', { name })
        .className.match(/(?:^|\s)(h-\d+)(?:\s|$)/)?.[1];

    expect(heightOf('Remover e arquivar')).toBeDefined();
    expect(heightOf('Remover e arquivar')).toBe(
      heightOf(m.ministries_cancel()),
    );
  });

  it.each(
    ITEMS,
  )('changes nothing when the $item warning is cancelled', async (given) => {
    const { user, dialog } = await askToArchive(given);
    await within(dialog).findByRole('alert');

    await user.click(
      within(dialog).getByRole('button', { name: m.ministries_cancel() }),
    );

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(given.call).toHaveBeenCalledOnce();
    expect(given.call).not.toHaveBeenCalledWith(...given.ids, {
      confirmRemoval: true,
    });
  });
});
