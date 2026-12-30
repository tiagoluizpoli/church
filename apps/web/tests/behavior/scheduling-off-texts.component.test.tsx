import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEditPage } from '@/features/core/calendar/components/planning-admin/event-edit-page';
import { InviteDialog } from '@/features/core/invitations/components/invite-dialog';
import { ChangeMinistryAccessDialog } from '@/features/core/people/components/change-ministry-access-dialog';
import { GiveRoleDialog } from '@/features/core/people/components/give-role-dialog';
import { RemoveFromMinistryDialog } from '@/features/core/people/components/remove-from-ministry-dialog';
import type { GetPerson200 } from '@/infrastructure/api/churchAPI.schemas';
import { AccessReadsProvider } from '@/shared/components/access-reads';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';
import { callerCapabilitiesState } from '@/tests/setup/caller-capabilities';
import { renderWithProviders } from '@/tests/setup/render';

/** Core's texts that speak of schedules only while the Church has Scheduling on. */

const church = vi.hoisted(() => ({ schedulingOff: false, isResolving: false }));

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    // An Open Cycle's scheduled Event: its details page.
    getCycle: async () => ({
      cycle: { id: 'c-1', state: 'open' },
      events: [
        {
          event: {
            id: 'e-1',
            title: 'Culto',
            status: 'scheduled',
            start: '2026-10-18T12:00:00.000Z',
            end: '2026-10-18T15:00:00.000Z',
          },
          eventTimeBlocks: [],
        },
      ],
    }),
    listMinistries: async () => ({ ministries: [] }),
    listMinistryRoles: async () => ({ roles: [] }),
  },
  invitationsApi: {},
  peopleApi: {},
}));
vi.mock('@/shared/hooks/use-caller-capabilities', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/hooks/use-caller-capabilities')
  >()),
  // Held whatever the state, so only the texts can differ.
  useCallerCapabilities: () => ({
    ...callerCapabilitiesState({ isChurchAdmin: true }),
    modulesOn: callerCapabilitiesState(church).modulesOn,
  }),
}));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => vi.fn(),
  // No router here: nothing is ever being left.
  useRouterState: () => false,
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

const card = (ministryAccessLevel: 'leader' | 'volunteer') => ({
  membershipId: 'mm-1',
  ministryId: 'ministry-1',
  ministryName: 'Louvor',
  ministryAccessLevel,
  isLastLeader: false,
  leaderSince: null,
  roles: [{ id: 'r-1', name: 'Baixo', archived: false }],
  canEditRoles: true,
  canChangeMinistryAccess: true,
  canEndMembership: true,
  canDropLeadership: false,
});

const churchAccess = {
  accessLevel: 'member',
  isOwner: false,
  isSelf: false,
  canGiveRoles: true,
  roles: [],
  givableRoles: ['admin'],
  ownershipTransfer: { pending: null, start: null },
} as unknown as NonNullable<GetPerson200['churchAccess']>;

const person: GetPerson200 = {
  id: 'u-ana',
  name: 'Ana',
  email: 'ana@example.com',
  ministries: [card('volunteer')],
  addableMinistries: [],
  volunteersInAnotherChurch: false,
  churchAccess,
};

const levelDialog = (held: 'leader' | 'volunteer') => (
  <ChangeMinistryAccessDialog
    memberId="u-ana"
    personName="Ana"
    card={card(held)}
    isSelf={false}
    open
    onOpenChange={vi.fn()}
  />
);

const removeDialog = (isSelf: boolean) => (
  <RemoveFromMinistryDialog
    memberId="u-ana"
    personName="Ana"
    card={card('volunteer')}
    isSelf={isSelf}
    open
    onOpenChange={vi.fn()}
  />
);

interface TextCase {
  place: string;
  ui: ReactElement;
  /** Pressed first, for a dialog that opens itself. */
  opens?: () => string;
  on: { pt: string; en: string };
  off: { pt: string; en: string };
}

const CASES: TextCase[] = [
  {
    place: "editing an Event's title or place",
    ui: <EventEditPage cycleId="c-1" eventId="e-1" />,
    on: {
      pt: 'Corrija o título, os locais e o que aparece na página pública. As horas, os turnos e as escalas permanecem como estão e ninguém é notificado.',
      en: 'Correct the title, the places and what shows on the public page. Times, shifts and assignments stay as they are, and nobody is notified.',
    },
    off: {
      pt: 'Corrija o título, os locais e o que aparece na página pública. As horas permanecem como estão e ninguém é notificado.',
      en: 'Correct the title, the places and what shows on the public page. Times stay as they are, and nobody is notified.',
    },
  },
  {
    place: 'making someone leader',
    ui: levelDialog('volunteer'),
    on: {
      pt: 'Ana poderá montar as escalas e cuidar das pessoas de Louvor. As funções e escalas de Ana continuam como estão.',
      en: 'Ana will be able to build the Schedules and look after the people of Louvor. Their own Roles and Assignments stay as they are.',
    },
    off: {
      pt: 'Ana poderá cuidar das pessoas de Louvor. As funções de Ana continuam como estão.',
      en: 'Ana will be able to look after the people of Louvor. Their own Roles stay as they are.',
    },
  },
  {
    place: 'making someone volunteer',
    ui: levelDialog('leader'),
    on: {
      pt: 'Ana deixará de montar as escalas e de cuidar das pessoas de Louvor. As funções e escalas de Ana continuam como estão.',
      en: 'Ana will no longer build the Schedules or look after the people of Louvor. Their own Roles and Assignments stay as they are.',
    },
    off: {
      pt: 'Ana deixará de cuidar das pessoas de Louvor. As funções de Ana continuam como estão.',
      en: 'Ana will no longer look after the people of Louvor. Their own Roles stay as they are.',
    },
  },
  {
    place: 'giving the leader role',
    ui: (
      <GiveRoleDialog
        person={person}
        access={churchAccess}
        open
        onOpenChange={vi.fn()}
        onLead={vi.fn()}
      />
    ),
    on: {
      pt: 'Monta as escalas e cuida das pessoas do ministério.',
      en: 'Builds the Schedules and looks after the people of the Ministry.',
    },
    off: {
      pt: 'Cuida das pessoas do ministério.',
      en: 'Looks after the people of the Ministry.',
    },
  },
  {
    place: 'inviting a volunteer',
    ui: <InviteDialog />,
    opens: m.invitations_invite_open,
    on: {
      pt: 'Serve nas escalas de um ministério, nas funções que você marcar.',
      en: "Serves on a ministry's schedules, in the roles you check.",
    },
    off: {
      pt: 'Serve nas funções que você marcar.',
      en: 'Serves in the Roles you tick.',
    },
  },
  {
    place: 'inviting a leader',
    ui: <InviteDialog />,
    opens: m.invitations_invite_open,
    on: {
      pt: 'Monta as escalas e cuida das pessoas de um ministério.',
      en: "Builds the schedules and looks after a ministry's people.",
    },
    off: {
      pt: 'Cuida das pessoas de um ministério.',
      en: "Looks after a ministry's people.",
    },
  },
  {
    place: 'removing someone from a Ministry',
    ui: removeDialog(false),
    on: {
      pt: 'Ana deixa de servir em Louvor, e as consultas de disponibilidade em aberto deste ministério são retiradas. O serviço anterior, as funções e os outros ministérios continuam. Para voltar, adicione a pessoa ao ministério de novo.',
      en: 'Ana stops serving in Louvor, and their open availability checks for it are withdrawn. Past service, Roles and other Ministries stay. To rejoin, add them to the Ministry again.',
    },
    off: {
      pt: 'Ana deixa de servir em Louvor. O serviço anterior, as funções e os outros ministérios continuam. Para voltar, adicione a pessoa ao ministério de novo.',
      en: 'Ana stops serving in Louvor. Past service, Roles and other Ministries stay. To rejoin, add them to the Ministry again.',
    },
  },
  {
    place: 'leaving a Ministry',
    ui: removeDialog(true),
    on: {
      pt: 'Você deixa de servir em Louvor, e as consultas de disponibilidade em aberto deste ministério são retiradas. Seu serviço anterior, suas funções e seus outros ministérios continuam. Para voltar, alguém precisa adicionar você ao ministério de novo.',
      en: 'You stop serving in Louvor, and its open availability requests are withdrawn. Your past service, Roles and other Ministries stay. To come back, someone needs to add you to the Ministry again.',
    },
    off: {
      pt: 'Você deixa de servir em Louvor. Seu serviço anterior, suas funções e seus outros ministérios continuam. Para voltar, alguém precisa adicionar você ao ministério de novo.',
      en: 'You stop serving in Louvor. Your past service, Roles and other Ministries stay. To come back, someone needs to add you to the Ministry again.',
    },
  },
];

const STATES = [
  { state: 'on', given: { schedulingOff: false, isResolving: false } },
  { state: 'off', given: { schedulingOff: true, isResolving: false } },
  // Unknown counts as not off.
  { state: 'unknown', given: { schedulingOff: true, isResolving: true } },
] as const;

const READS = CASES.flatMap((text) =>
  STATES.flatMap(({ state, given }) =>
    (['pt', 'en'] as const).map((language) => ({
      ...text,
      state,
      given,
      language,
      expected: text[state === 'off' ? 'off' : 'on'][language],
      absent: text[state === 'off' ? 'on' : 'off'][language],
    })),
  ),
);

afterEach(() => overwriteGetLocale(() => 'pt-BR'));

describe('what Core says of schedules', () => {
  it.each(READS)('$place, while Scheduling is $state, in $language', async ({
    ui,
    opens,
    given,
    language,
    expected,
    absent,
  }) => {
    Object.assign(church, given);
    overwriteGetLocale(() => (language === 'pt' ? 'pt-BR' : 'en'));
    renderWithProviders(
      <CallerCapabilitiesScopeProvider churchId={DEFAULT_CHURCH_ID} userId="u1">
        <AccessReadsProvider reads={[]}>{ui}</AccessReadsProvider>
      </CallerCapabilitiesScopeProvider>,
    );
    if (opens) {
      const trigger = await screen.findByRole('button', { name: opens() });
      await userEvent.setup().click(trigger);
    }

    expect(await screen.findByText(expected)).toBeVisible();
    expect(screen.queryByText(absent)).not.toBeInTheDocument();
  });
});
