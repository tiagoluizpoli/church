import { m } from '@church/i18n/messages';
import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invitationListQueryKey } from '@/features/core/invitations/invitation-queries';
import type { GetCallerCapabilities200 } from '@/infrastructure/api/churchAPI.schemas';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const listInvitations = vi.fn();
const listMinistries = vi.fn();
const listMinistryRoles = vi.fn();
const mintMinistryInvitation = vi.fn();
const mintAdminInvitation = vi.fn();
const getMinistry = vi.fn();
const toastSuccess = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  invitationsApi: {
    listInvitations: (...args: unknown[]) => listInvitations(...args),
    mintAdminInvitation: (...args: unknown[]) => mintAdminInvitation(...args),
  },
  adminApi: {
    listMinistries: (...args: unknown[]) => listMinistries(...args),
    listMinistryRoles: (...args: unknown[]) => listMinistryRoles(...args),
    getMinistry: (...args: unknown[]) => getMinistry(...args),
    listSectors: async () => ({ sectors: [] }),
    listMinistryMembers: async () => ({
      items: [],
      counts: { total: 0, leaders: 0, volunteers: 0 },
    }),
    mintMinistryInvitation: (...args: unknown[]) =>
      mintMinistryInvitation(...args),
  },
  callerCapabilitiesApi: {
    getCallerCapabilities: (...args: unknown[]) =>
      getCallerCapabilities(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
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

const WORSHIP = { id: 'm-worship', name: 'Worship' };
const KIDS = { id: 'm-kids', name: 'Kids' };
const ROLES: Record<string, { id: string; name: string }[]> = {
  'm-worship': [
    { id: 'r-singer', name: 'Singer' },
    { id: 'r-drums', name: 'Drums' },
  ],
  'm-kids': [],
  'm-youth': [{ id: 'r-teacher', name: 'Teacher' }],
};
const YOUTH = { id: 'm-youth', name: 'Youth' };

function signInAs(capabilities: GetCallerCapabilities200) {
  getCallerCapabilities.mockResolvedValue(capabilities);
}

function offerMinistries(ministries: { id: string; name: string }[]) {
  listMinistries.mockResolvedValue({ ministries });
}

function refusal(status: number, data: Record<string, unknown>) {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
    data,
  } as AxiosResponse);
}

async function openInvite() {
  const user = userEvent.setup();
  const { queryClient } = renderRoute({
    initialPath: '/app/people/invitations',
    churchTimezone: 'UTC',
  });
  await user.click(
    await screen.findByRole('button', { name: m.invitations_invite_open() }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: m.invitations_invite_title(),
  });
  return { user, dialog, queryClient };
}

/** The Ministry's Membros tab opens the dialog with that Ministry filled in. */
async function openInviteFromMinistry(ministry: { id: string; name: string }) {
  offerMinistries([WORSHIP, ministry]);
  getMinistry.mockResolvedValue(ministry);
  const user = userEvent.setup();
  const { queryClient } = renderRoute({
    initialPath: `/app/ministries/${ministry.id}/members`,
    churchTimezone: 'UTC',
  });
  await user.click(
    await screen.findByRole('button', { name: m.invitations_invite_open() }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: m.invitations_invite_title(),
  });
  return { user, dialog, queryClient };
}

function ministryPicker(dialog: HTMLElement) {
  return within(dialog).getByRole('combobox', {
    name: m.invitations_invite_ministry_label(),
  });
}

interface ChooseMinistryInput {
  user: ReturnType<typeof userEvent.setup>;
  dialog: HTMLElement;
  name: string;
}

async function chooseMinistry({ user, dialog, name }: ChooseMinistryInput) {
  await user.click(
    within(dialog).getByRole('combobox', {
      name: m.invitations_invite_ministry_label(),
    }),
  );
  await user.click(await screen.findByRole('option', { name }));
}

beforeEach(() => {
  vi.clearAllMocks();
  signInAs(callerCapabilitiesFixture({ isChurchAdmin: true }));
  listInvitations.mockResolvedValue({ items: [] });
  offerMinistries([WORSHIP, KIDS]);
  listMinistryRoles.mockImplementation(async (ministryId: string) => ({
    roles: ROLES[ministryId] ?? [],
  }));
  mintMinistryInvitation.mockResolvedValue({ id: 'new-offer' });
  mintAdminInvitation.mockResolvedValue({
    id: 'admin-offer',
    outcome: 'created',
  });
});

describe('Invite dialog', () => {
  it('invites to the Church, describing each way in, with a Ministry only for a Volunteer or leader', async () => {
    const { user, dialog } = await openInvite();

    expect(dialog).toHaveAccessibleName('Convidar pessoa para a igreja');
    expect(dialog).toHaveAccessibleDescription(
      'A pessoa recebe o convite por e-mail e informa o próprio nome ao entrar. Voluntários e líderes já entram em um ministério.',
    );
    const joinsAs = within(dialog).getByRole('radiogroup', {
      name: 'Entra como',
    });
    const choices = within(joinsAs).getAllByRole('radio');
    expect(
      choices.map((choice) => choice.getAttribute('aria-checked')),
    ).toEqual(['true', 'false', 'false']);
    expect(choices[0]).toHaveAccessibleName('Voluntário');
    expect(choices[0]).toHaveAccessibleDescription(
      'Serve nas escalas de um ministério, nas funções que você marcar.',
    );
    expect(choices[1]).toHaveAccessibleName('Líder do ministério');
    expect(choices[1]).toHaveAccessibleDescription(
      'Monta as escalas e cuida das pessoas de um ministério.',
    );
    expect(choices[2]).toHaveAccessibleName('Administrador');
    expect(choices[2]).toHaveAccessibleDescription(
      'Cuida de toda a igreja, sem precisar de um ministério.',
    );
    expect(ministryPicker(dialog)).toBeVisible();

    await user.click(choices[2]);

    expect(dialog).toHaveAccessibleName('Convidar pessoa para a igreja');
    expect(
      within(dialog).queryByRole('combobox', {
        name: m.invitations_invite_ministry_label(),
      }),
    ).toBeNull();
  });

  it('shows a skeleton while the Roles first load, then keeps them during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    listMinistryRoles.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { user, dialog, queryClient } = await openInvite();
    await chooseMinistry({ user, dialog, name: 'Worship' });

    const busy = await within(dialog).findByLabelText(
      m.invitations_invite_roles_loading(),
    );
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    listMinistryRoles.mockReturnValue(new Promise(() => undefined));
    release({ roles: ROLES['m-worship'] });
    expect(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    ).toBeVisible();

    void queryClient.invalidateQueries();
    await waitFor(() => expect(listMinistryRoles).toHaveBeenCalledTimes(2));
    expect(
      within(dialog).getByRole('checkbox', { name: 'Singer' }),
    ).toBeVisible();
    expect(
      within(dialog).queryByLabelText(m.invitations_invite_roles_loading()),
    ).toBeNull();
  });

  it('lets an admin invite a Volunteer with Select all, then closes, toasts and refreshes the list', async () => {
    const { user, dialog } = await openInvite();

    expect(within(dialog).queryByLabelText(/name/i)).toBeNull();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'ana@example.com',
    );
    await chooseMinistry({ user, dialog, name: 'Worship' });
    await user.click(
      await within(dialog).findByRole('button', {
        name: m.invitations_invite_select_all(),
      }),
    );
    expect(
      within(dialog).getByRole('checkbox', { name: 'Singer' }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole('checkbox', { name: 'Drums' }),
    ).toBeChecked();
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mintMinistryInvitation).toHaveBeenCalledWith('m-worship', {
      email: 'ana@example.com',
      ministryAccessLevel: 'volunteer',
      roleIds: ['r-singer', 'r-drums'],
    });
    expect(toastSuccess).toHaveBeenCalledWith(
      m.invitations_invite_sent_toast({ email: 'ana@example.com' }),
    );
    await waitFor(() => expect(listInvitations).toHaveBeenCalledTimes(2));
  });

  it('presets the only led Ministry and offers a leader no leader grant', async () => {
    signInAs(callerCapabilitiesFixture({ ledMinistries: 1 }));
    offerMinistries([WORSHIP]);
    const { user, dialog } = await openInvite();

    expect(within(dialog).queryByRole('radio')).toBeNull();
    // One Ministry is read, not picked, and no word of inviting leaders (#2063).
    expect(await within(dialog).findByText('Worship')).toBeVisible();
    expect(
      within(dialog).queryByRole('combobox', {
        name: m.invitations_invite_ministry_label(),
      }),
    ).toBeNull();
    expect(
      within(dialog).getByText(m.invitations_invite_description_volunteers()),
    ).toBeVisible();
    expect(
      within(dialog).getByText(m.ministry_add_member_as_volunteer()),
    ).toBeVisible();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'bia@example.com',
    );
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Drums' }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    await waitFor(() =>
      expect(mintMinistryInvitation).toHaveBeenCalledWith('m-worship', {
        email: 'bia@example.com',
        ministryAccessLevel: 'volunteer',
        roleIds: ['r-drums'],
      }),
    );
  });

  it('requires a Role for a Volunteer but lets a leader offer have none, and clears Roles on Ministry change', async () => {
    const { user, dialog } = await openInvite();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'caio@example.com',
    );
    await chooseMinistry({ user, dialog, name: 'Worship' });
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );
    await chooseMinistry({ user, dialog, name: 'Kids' });

    expect(
      await within(dialog).findByText(m.ministry_add_member_no_roles(), {
        exact: false,
      }),
    ).toBeVisible();
    const rolesLink = within(dialog).getByRole('link', {
      name: new RegExp(m.invitations_invite_add_role()),
    });
    expect(rolesLink).toHaveAttribute('href', '/app/ministries/m-kids/roles');
    expect(rolesLink).toHaveAttribute('target', '_blank');

    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );
    expect(
      within(dialog).getByText(m.error_validation_invitation_role_required()),
    ).toBeVisible();
    expect(mintMinistryInvitation).not.toHaveBeenCalled();

    await user.click(
      within(dialog).getByRole('radio', {
        name: m.invitations_invite_as_leader(),
      }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );
    await waitFor(() =>
      expect(mintMinistryInvitation).toHaveBeenCalledWith('m-kids', {
        email: 'caio@example.com',
        ministryAccessLevel: 'leader',
        roleIds: [],
      }),
    );
  });

  it('takes focus to the first field a send refused, so a phone shows what to fix', async () => {
    const { user, dialog } = await openInvite();
    const email = within(dialog).getByLabelText(
      m.invitations_invite_email_label(),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );
    await waitFor(() => expect(email).toHaveFocus());

    await user.type(email, 'ana@example.com');
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );
    await waitFor(() => expect(ministryPicker(dialog)).toHaveFocus());

    await chooseMinistry({ user, dialog, name: 'Worship' });
    const singer = await within(dialog).findByRole('checkbox', {
      name: 'Singer',
    });
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );
    await waitFor(() => expect(singer).toHaveFocus());
    expect(mintMinistryInvitation).not.toHaveBeenCalled();
  });

  it('explains no active Ministry, with the Create Ministry shortcut for admins only, and refreshes on return', async () => {
    offerMinistries([]);
    const { dialog } = await openInvite();

    expect(
      await within(dialog).findByText(m.invitations_invite_no_ministry()),
    ).toBeVisible();
    const link = within(dialog).getByRole('link', {
      name: new RegExp(m.invitations_invite_create_ministry()),
    });
    expect(link).toHaveAttribute('href', '/app/ministries');
    expect(link).toHaveAttribute('target', '_blank');

    const callsBefore = listMinistries.mock.calls.length;
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() =>
      expect(listMinistries.mock.calls.length).toBeGreaterThan(callsBefore),
    );
    act(() => focusManager.setFocused(undefined));
  });

  it('explains no active Ministry to a leader without the Create Ministry shortcut', async () => {
    signInAs(callerCapabilitiesFixture({ ledMinistries: 1 }));
    offerMinistries([]);
    const { dialog } = await openInvite();

    expect(
      await within(dialog).findByText(m.invitations_invite_no_ministry()),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole('link', {
        name: new RegExp(m.invitations_invite_create_ministry()),
      }),
    ).not.toBeInTheDocument();
  });

  it('disables sending while the Ministry list failed, with its retry on screen', async () => {
    listMinistries.mockRejectedValue(new Error('offline'));
    const { dialog } = await openInvite();

    expect(
      await within(dialog).findByText(m.invitations_invite_options_failed()),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('button', { name: m.invitations_retry() }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: m.invitations_invite_submit() }),
    ).toBeDisabled();
  });

  it('keeps every input and explains a duplicate refusal, blocking resubmits while pending', async () => {
    let reject: (error: unknown) => void = () => {};
    mintMinistryInvitation.mockReturnValue(
      new Promise((_resolve, rejectPromise) => {
        reject = rejectPromise;
      }),
    );
    const { user, dialog } = await openInvite();
    const email = within(dialog).getByLabelText(
      m.invitations_invite_email_label(),
    );
    await user.type(email, 'ana@example.com');
    await chooseMinistry({ user, dialog, name: 'Worship' });
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    const pending = within(dialog).getByRole('button', {
      name: m.invitations_invite_submitting(),
    });
    expect(pending).toBeDisabled();
    await act(async () => {
      reject(
        refusal(409, {
          error: 'PENDING_MINISTRY_INVITATION_EXISTS',
          message: 'server text',
          existingInvitation: {
            id: 'old',
            createdAt: '2026-10-30T15:00:00.000Z',
          },
        }),
      );
    });

    expect(
      await within(dialog).findByText(
        m.invitations_invite_already_invited({ date: '30/10/2026 15:00' }),
      ),
    ).toBeVisible();
    expect(email).toHaveValue('ana@example.com');
    expect(
      within(dialog).getByRole('checkbox', { name: 'Singer' }),
    ).toBeChecked();
    expect(mintMinistryInvitation).toHaveBeenCalledTimes(1);
  });

  it('keeps a typed email when the no-props dialog is closed and reopened', async () => {
    const { user, dialog } = await openInvite();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'ana@example.com',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(
      screen.getByRole('button', { name: m.invitations_invite_open() }),
    );

    const reopened = await screen.findByRole('dialog', {
      name: m.invitations_invite_title(),
    });
    expect(
      within(reopened).getByLabelText(m.invitations_invite_email_label()),
    ).toHaveValue('ana@example.com');
  });

  it('translates an already-member refusal and scrolls it into view', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    mintMinistryInvitation.mockRejectedValue(
      refusal(409, { error: 'INVITEE_ALREADY_MINISTRY_MEMBER', message: 'x' }),
    );
    const { user, dialog } = await openInvite();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'member@example.com',
    );
    await chooseMinistry({ user, dialog, name: 'Worship' });
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    expect(
      await within(dialog).findByText(
        m.error_invitee_already_ministry_member(),
      ),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        scrollIntoView.mock.contexts.filter((element) =>
          dialog.contains(element as Node),
        ),
      ).toEqual([within(dialog).getByRole('alert')]),
    );
    scrollIntoView.mockRestore();
  });

  it('tells that an existing Church Member is added, not invited', async () => {
    mintMinistryInvitation.mockRejectedValue(
      refusal(409, { error: 'ADD_CHURCH_MEMBER_INSTEAD', message: 'x' }),
    );
    const { user, dialog } = await openInvite();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'member@example.com',
    );
    await chooseMinistry({ user, dialog, name: 'Worship' });
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    expect(
      await within(dialog).findByText(
        'Esta pessoa já faz parte da igreja. Adicione-a ao ministério em vez de convidá-la.',
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('link', {
        name: /^Abrir os membros do ministério/,
      }),
    ).toHaveAttribute('href', '/app/ministries/m-worship/members');
  });

  it('invites an Admin by email alone, dropping Ministry and Roles chosen before switching', async () => {
    const { user, dialog } = await openInvite();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'ana@example.com',
    );
    await chooseMinistry({ user, dialog, name: 'Worship' });
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );

    await user.click(
      within(dialog).getByRole('radio', {
        name: m.invitations_invite_as_admin(),
      }),
    );

    expect(
      screen.getByRole('dialog', { name: m.invitations_invite_title() }),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole('combobox', {
        name: m.invitations_invite_ministry_label(),
      }),
    ).toBeNull();
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mintAdminInvitation).toHaveBeenCalledWith({
      email: 'ana@example.com',
    });
    expect(mintMinistryInvitation).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledWith(
      m.invitations_invite_sent_toast({ email: 'ana@example.com' }),
    );
    await waitFor(() => expect(listInvitations).toHaveBeenCalledTimes(2));
  });

  it('says when an Admin invite upgraded an existing invitation', async () => {
    mintAdminInvitation.mockResolvedValue({ outcome: 'upgraded' });
    const { user, dialog } = await openInvite();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'pair@example.com',
    );
    await user.click(
      within(dialog).getByRole('radio', {
        name: m.invitations_invite_as_admin(),
      }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.invitations_invite_upgraded_toast({ email: 'pair@example.com' }),
      ),
    );
  });

  it.each([
    [
      'INVITEE_ALREADY_CHURCH_MEMBER',
      m.error_invitee_already_church_member,
      ['/app/people?search=member%40example.com'],
    ],
    [
      'PENDING_CHURCH_INVITATION_EXISTS',
      m.error_pending_church_invitation_exists,
      [],
    ],
  ])('keeps the Admin form, explains %s and links to a person who is here already', async (code, message, links) => {
    mintAdminInvitation.mockRejectedValue(
      refusal(409, { error: code, message: 'server text' }),
    );
    const { user, dialog } = await openInvite();
    const email = within(dialog).getByLabelText(
      m.invitations_invite_email_label(),
    );
    await user.type(email, 'member@example.com');
    await user.click(
      within(dialog).getByRole('radio', {
        name: m.invitations_invite_as_admin(),
      }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    expect(await within(dialog).findByText(message())).toBeVisible();
    expect(
      within(within(dialog).getByRole('alert'))
        .queryAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(links);
    expect(email).toHaveValue('member@example.com');
    expect(
      within(dialog).getByRole('radio', {
        name: m.invitations_invite_as_admin(),
      }),
    ).toBeChecked();
  });

  it('offers a Ministry leader no Admin option', async () => {
    signInAs(callerCapabilitiesFixture({ ledMinistries: 1 }));
    offerMinistries([WORSHIP]);
    const { dialog } = await openInvite();

    expect(
      within(dialog).queryByRole('radio', {
        name: m.invitations_invite_as_admin(),
      }),
    ).toBeNull();
  });
  it('opens with the given Ministry chosen and its Roles offered, and invites into it', async () => {
    const { user, dialog, queryClient } = await openInviteFromMinistry(YOUTH);
    const convites = invitationListQueryKey({ churchId: DEFAULT_CHURCH_ID });
    queryClient.setQueryData(convites, { pages: [], pageParams: [] });

    await waitFor(() =>
      expect(ministryPicker(dialog)).toHaveTextContent('Youth'),
    );
    // Inviting an Admin drops the Ministry, so a Ministry's page never offers it.
    expect(
      within(dialog).queryByRole('radio', {
        name: m.invitations_invite_as_admin(),
      }),
    ).toBeNull();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'dani@example.com',
    );
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Teacher' }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mintMinistryInvitation).toHaveBeenCalledWith('m-youth', {
      email: 'dani@example.com',
      ministryAccessLevel: 'volunteer',
      roleIds: ['r-teacher'],
    });
    // Pessoas → Convites shows the new row on its next visit.
    expect(queryClient.getQueryState(convites)?.isInvalidated).toBe(true);
  });

  it('lets an admin choose the level for the given Ministry', async () => {
    const { user, dialog } = await openInviteFromMinistry(YOUTH);
    await waitFor(() =>
      expect(ministryPicker(dialog)).toHaveTextContent('Youth'),
    );
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'eva@example.com',
    );
    await user.click(
      within(dialog).getByRole('radio', {
        name: m.invitations_invite_as_leader(),
      }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    await waitFor(() =>
      expect(mintMinistryInvitation).toHaveBeenCalledWith('m-youth', {
        email: 'eva@example.com',
        ministryAccessLevel: 'leader',
        roleIds: [],
      }),
    );
  });

  it('chooses the given Ministry for a leader of several, offering Volunteer only', async () => {
    signInAs(callerCapabilitiesFixture({ ledMinistries: 2 }));
    const { user, dialog } = await openInviteFromMinistry(YOUTH);

    await waitFor(() =>
      expect(ministryPicker(dialog)).toHaveTextContent('Youth'),
    );
    expect(within(dialog).queryByRole('radio')).toBeNull();
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'fabi@example.com',
    );
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Teacher' }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    await waitFor(() =>
      expect(mintMinistryInvitation).toHaveBeenCalledWith('m-youth', {
        email: 'fabi@example.com',
        ministryAccessLevel: 'volunteer',
        roleIds: ['r-teacher'],
      }),
    );
  });

  it('keeps a Ministry changed in the dialog after a failed send, and chooses the given one again on reopening', async () => {
    mintMinistryInvitation.mockRejectedValue(
      refusal(409, { error: 'INVITEE_ALREADY_MINISTRY_MEMBER', message: 'x' }),
    );
    const { user, dialog } = await openInviteFromMinistry(YOUTH);
    await waitFor(() =>
      expect(ministryPicker(dialog)).toHaveTextContent('Youth'),
    );
    await user.type(
      within(dialog).getByLabelText(m.invitations_invite_email_label()),
      'gil@example.com',
    );
    await chooseMinistry({ user, dialog, name: 'Worship' });
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_invite_submit(),
      }),
    );

    expect(
      await within(dialog).findByText(
        m.error_invitee_already_ministry_member(),
      ),
    ).toBeVisible();
    expect(ministryPicker(dialog)).toHaveTextContent('Worship');
    expect(
      within(dialog).getByRole('checkbox', { name: 'Singer' }),
    ).toBeChecked();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(
      screen.getByRole('button', { name: m.invitations_invite_open() }),
    );
    const reopened = await screen.findByRole('dialog', {
      name: m.invitations_invite_title(),
    });
    expect(ministryPicker(reopened)).toHaveTextContent('Youth');
    expect(
      await within(reopened).findByRole('checkbox', { name: 'Teacher' }),
    ).not.toBeChecked();
  });
});
