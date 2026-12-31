import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GetAccountDeletion200 } from '@/infrastructure/api/churchAPI.schemas';
import { activeChurchApiMock } from '@/tests/setup/active-church';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getSession = vi.fn();
const accountApiMock = vi.hoisted(() => ({
  getAccountDeletion: vi.fn(),
  deleteAccount: vi.fn(),
  getAccountPhoto: vi.fn(),
}));
const requestPasswordReset = vi.hoisted(() => vi.fn());

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    signOut: vi.fn(),
    requestPasswordReset,
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  accountApi: accountApiMock,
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

const PASSWORD = 'correct-horse';
const PRIVACY_EMAIL = 'privacidade@church.test';

const MEMBER: GetAccountDeletion200 = {
  refusals: [],
  churches: [
    {
      churchId: 'church-a',
      churchName: 'Igreja Alfa',
      timezone: 'America/Sao_Paulo',
      endedMinistries: ['Louvor'],
      leaderlessMinistries: ['Recepção'],
      withdrawnAssignments: [
        {
          assignmentId: 'assignment-1',
          eventName: 'Culto de domingo',
          // 09:00 in São Paulo: the Shift shows in its own Church's time zone.
          shiftStart: '2026-12-27T12:00:00Z',
          roleName: 'Violão',
        },
      ],
    },
  ],
  privacyEmail: PRIVACY_EMAIL,
};

interface ApiErrorInput {
  status: number;
  data: unknown;
}

function apiError({ status, data }: ApiErrorInput): AxiosError {
  const response: AxiosResponse = {
    status,
    statusText: String(status),
    data,
    headers: {},
    config: { headers: new AxiosHeaders() },
  };
  return new AxiosError(
    'Request failed',
    undefined,
    undefined,
    undefined,
    response,
  );
}

function renderAccount() {
  return renderRoute({ initialPath: '/app/account' });
}

async function openDeletion() {
  await userEvent.click(
    await screen.findByRole('button', { name: m.account_delete_open() }),
  );
}

async function fillConfirmation(password = PASSWORD) {
  const user = userEvent.setup();
  await openDeletion();
  await user.type(
    await screen.findByLabelText(m.account_delete_password_label()),
    password,
  );
  await user.type(
    screen.getByLabelText(
      m.account_delete_confirm_label({ word: m.account_delete_confirm_word() }),
    ),
    m.account_delete_confirm_word(),
  );
  return user;
}

function deleteButton() {
  return screen.getByRole('button', { name: m.account_delete_title() });
}

describe('the "Minha conta" route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    getSession.mockResolvedValue({
      data: {
        user: { id: 'u1', name: 'Marta Leme', email: 'marta@example.test' },
        session: {},
      },
    });
    // A person in no Church: the page lives outside the Active Church guard.
    activeChurchApiMock.getActiveChurchStatus.mockResolvedValue({
      status: 'no_membership',
    });
    accountApiMock.getAccountDeletion.mockResolvedValue(MEMBER);
    accountApiMock.getAccountPhoto.mockResolvedValue({ photoUrl: null });
  });

  it('shares a row between who the person is and the photo from lg (#1987)', async () => {
    renderAccount();

    const photo = await screen.findByRole('region', {
      name: m.account_photo_title(),
    });
    const row = photo.parentElement;
    expect(row).toHaveClass('lg:grid-cols-2');
    expect(row).toContainElement(
      screen.getByRole('heading', { name: m.account_page_title() }),
    );
  });

  it('centres the page, at most 64rem wide, for a person with no Church (#1987)', async () => {
    renderAccount();

    const main = await screen.findByRole('main');
    expect(main.parentElement).toHaveClass('mx-auto', 'max-w-5xl');
  });

  it("shows the Foto section with the person's initials and no photo yet (#1803)", async () => {
    renderAccount();

    expect(
      await screen.findByRole('heading', { name: m.account_photo_title() }),
    ).toBeVisible();
    expect(await screen.findByTestId('account-photo')).toHaveTextContent('ML');
    expect(
      screen.getByRole('button', { name: m.account_photo_add() }),
    ).toBeVisible();
    expect(accountApiMock.getAccountPhoto).toHaveBeenCalledTimes(1);
  });

  it('says that issued invoices stay as they are (#1977)', async () => {
    renderAccount();

    await openDeletion();
    const line = await screen.findByText(m.account_delete_stays_invoices());
    expect(line).toBeVisible();
    const portuguese = m.account_delete_stays_invoices({}, { locale: 'pt-BR' });
    const english = m.account_delete_stays_invoices({}, { locale: 'en' });
    expect(portuguese).toBe('Notas fiscais já emitidas não mudam.');
    expect(english).toBe("Notas fiscais already issued aren't changed.");
  });

  it('shows the name and email, what is deleted in each Church and what stays', async () => {
    renderAccount();

    expect(
      await screen.findByRole('heading', { name: m.account_page_title() }),
    ).toBeVisible();
    expect(screen.getByText('Marta Leme')).toBeVisible();
    expect(screen.getByText('marta@example.test')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: /Marta/ })).toBeNull();

    await openDeletion();
    expect(await screen.findByText('Igreja Alfa')).toBeVisible();
    expect(screen.getByText('Louvor')).toBeVisible();
    expect(screen.getByText('27/12/2026 09:00')).toBeVisible();
    expect(screen.getByText(/Culto de domingo/)).toHaveTextContent('Violão');
    expect(
      screen.getByText(
        m.account_delete_leaderless({ ministryName: 'Recepção' }),
      ),
    ).toBeVisible();
    expect(
      screen.getByText(m.account_delete_stays_past_service()),
    ).toBeVisible();
    expect(screen.getByText(m.account_delete_stays_logs())).toBeVisible();
    expect(
      screen.getByText(m.account_delete_stays_others_text()),
    ).toBeVisible();
    expect(screen.getByText(m.account_delete_stays_sent())).toBeVisible();
    expect(screen.getByText(m.account_delete_stays_backups())).toBeVisible();
    expect(
      screen.getByText(m.account_delete_stays_billing_details()),
    ).toBeVisible();
  });

  it('lists two Shifts of the same Role in one Event, each at its own start', async () => {
    const [church] = MEMBER.churches;
    if (!church) throw new Error('one Church');
    accountApiMock.getAccountDeletion.mockResolvedValue({
      ...MEMBER,
      churches: [
        {
          ...church,
          withdrawnAssignments: [
            { ...church.withdrawnAssignments[0], assignmentId: 'assignment-1' },
            {
              assignmentId: 'assignment-2',
              eventName: 'Culto de domingo',
              shiftStart: '2026-12-27T13:30:00Z',
              roleName: 'Violão',
            },
          ],
        },
      ],
    });
    renderAccount();

    await openDeletion();
    expect(await screen.findByText('27/12/2026 09:00')).toBeVisible();
    expect(screen.getByText('27/12/2026 10:30')).toBeVisible();
    expect(screen.getAllByText(/Culto de domingo/)).toHaveLength(2);
  });

  it('enables the button only with both the password and the word', async () => {
    renderAccount();
    const user = userEvent.setup();

    await openDeletion();
    const password = await screen.findByLabelText(
      m.account_delete_password_label(),
    );
    expect(deleteButton()).toBeDisabled();
    await user.type(password, PASSWORD);
    expect(deleteButton()).toBeDisabled();
    await user.type(
      screen.getByLabelText(
        m.account_delete_confirm_label({
          word: m.account_delete_confirm_word(),
        }),
      ),
      'EXCLUI',
    );
    expect(deleteButton()).toBeDisabled();
    await user.type(
      screen.getByLabelText(
        m.account_delete_confirm_label({
          word: m.account_delete_confirm_word(),
        }),
      ),
      'R',
    );
    expect(deleteButton()).toBeEnabled();
  });

  it('shows the loading state while it reads', async () => {
    accountApiMock.getAccountDeletion.mockReturnValue(new Promise(() => {}));
    renderAccount();

    expect(
      await screen.findByRole('status', { name: m.account_delete_loading() }),
    ).toHaveAttribute('aria-busy', 'true');
    expect(
      screen.queryByLabelText(m.account_delete_password_label()),
    ).toBeNull();
  });

  it('shows a failed read with a way to try again', async () => {
    accountApiMock.getAccountDeletion
      .mockRejectedValueOnce(apiError({ status: 400, data: {} }))
      .mockResolvedValue(MEMBER);
    renderAccount();

    const failed = await screen.findByTestId('account-delete-load-error');
    expect(failed).toHaveTextContent(m.account_delete_load_error());
    await userEvent.click(within(failed).getByRole('button'));

    await openDeletion();
    expect(await screen.findByText('Igreja Alfa')).toBeVisible();
  });

  it('lists the Churches they own, with a way to pass each on, and the privacy email; no form', async () => {
    accountApiMock.getAccountDeletion.mockResolvedValue({
      ...MEMBER,
      refusals: [
        {
          module: 'core',
          reason: 'church-owner',
          churchId: 'church-a',
          churchName: 'Igreja Alfa',
        },
        {
          module: 'core',
          reason: 'sole-member-owner',
          churchId: 'church-b',
          churchName: 'Igreja Beta',
        },
      ],
    });
    renderAccount();

    expect(
      await screen.findByText(m.account_delete_blocked_title()),
    ).toBeVisible();
    // Nothing to confirm, so nothing asks to be read first (#2009).
    expect(screen.queryByText(m.account_delete_description())).toBeNull();
    expect(
      screen.getByText(
        m.account_delete_blocked_owner({ churchName: 'Igreja Alfa' }),
      ),
    ).toBeVisible();
    // How the handover goes, and that it takes a while (#2060).
    expect(
      screen.getByText(
        'Você é Responsável por Igreja Alfa. Em Pessoas, abra a página de quem vai assumir e use “Tornar Responsável”. A passagem não é imediata: volte aqui quando ela terminar.',
      ),
    ).toBeVisible();
    expect(
      screen.getByRole('link', {
        name: m.account_delete_blocked_owner_link({
          churchName: 'Igreja Alfa',
        }),
      }),
    ).toHaveAttribute('href', '/app/people?church=church-a');
    expect(
      screen.getByText(
        m.account_delete_blocked_sole_member({ churchName: 'Igreja Beta' }),
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: PRIVACY_EMAIL })).toHaveAttribute(
      'href',
      `mailto:${PRIVACY_EMAIL}`,
    );
    expect(
      screen.queryByLabelText(m.account_delete_password_label()),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: m.account_delete_title() }),
    ).toBeNull();
  });

  it('says a wrong password deleted nothing', async () => {
    accountApiMock.deleteAccount.mockResolvedValue({
      kind: 'password-mismatch',
    });
    renderAccount();

    const user = await fillConfirmation('wrong-password');
    await user.click(deleteButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_delete_password_mismatch(),
    );
    expect(accountApiMock.deleteAccount).toHaveBeenCalledWith({
      password: 'wrong-password',
    });
  });

  it('says to wait after too many attempts', async () => {
    accountApiMock.deleteAccount.mockRejectedValue(
      apiError({
        status: 429,
        data: { error: 'RATE_LIMITED', message: 'Too many requests' },
      }),
    );
    renderAccount();

    const user = await fillConfirmation();
    await user.click(deleteButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_delete_too_many_attempts(),
    );
  });

  it('asks to try again when the Churches kept changing', async () => {
    accountApiMock.deleteAccount.mockRejectedValue(
      apiError({
        status: 409,
        data: { error: 'ACCOUNT_DELETION_TRY_AGAIN', message: 'Try again' },
      }),
    );
    renderAccount();

    const user = await fillConfirmation();
    await user.click(deleteButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_delete_try_again(),
    );
    expect(deleteButton()).toBeEnabled();
  });

  it('reads again what would happen when the Churches kept changing', async () => {
    accountApiMock.getAccountDeletion
      .mockResolvedValueOnce(MEMBER)
      .mockResolvedValue({
        ...MEMBER,
        churches: [{ ...MEMBER.churches[0], churchName: 'Igreja Beta' }],
      });
    accountApiMock.deleteAccount.mockRejectedValue(
      apiError({
        status: 409,
        data: { error: 'ACCOUNT_DELETION_TRY_AGAIN', message: 'Try again' },
      }),
    );
    renderAccount();

    const user = await fillConfirmation();
    await user.click(deleteButton());

    expect(await screen.findByText('Igreja Beta')).toBeVisible();
    expect(screen.queryByText('Igreja Alfa')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(
      m.account_delete_try_again(),
    );
  });

  it('keeps what it showed, and the typed password, when reading again fails', async () => {
    accountApiMock.getAccountDeletion
      .mockResolvedValueOnce(MEMBER)
      .mockRejectedValue(apiError({ status: 400, data: {} }));
    accountApiMock.deleteAccount.mockRejectedValue(
      apiError({
        status: 409,
        data: { error: 'ACCOUNT_DELETION_TRY_AGAIN', message: 'Try again' },
      }),
    );
    renderAccount();

    const user = await fillConfirmation();
    await user.click(deleteButton());

    await waitFor(() =>
      expect(accountApiMock.getAccountDeletion).toHaveBeenCalledTimes(2),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.account_delete_try_again(),
    );
    expect(screen.queryByTestId('account-delete-load-error')).toBeNull();
    expect(screen.getByText('Igreja Alfa')).toBeVisible();
    expect(
      screen.getByLabelText(m.account_delete_password_label()),
    ).toHaveValue(PASSWORD);
  });

  it('says so when a Church box has nothing but a name (#2060)', async () => {
    accountApiMock.getAccountDeletion.mockResolvedValue({
      ...MEMBER,
      churches: MEMBER.churches.map((church) => ({
        ...church,
        endedMinistries: [],
        leaderlessMinistries: [],
        withdrawnAssignments: [],
      })),
    });
    renderAccount();
    await openDeletion();

    expect(
      await screen.findByText(
        'Você não está em nenhum ministério nem escala aqui.',
      ),
    ).toBeVisible();
  });

  it('names the photo at the top only for who has one, with no line of its own (#2060)', async () => {
    accountApiMock.getAccountPhoto.mockResolvedValue({
      photoUrl: 'https://storage.test/photo.webp',
    });
    renderAccount();

    expect(
      await screen.findByText(
        'Sua conta e sua foto são excluídas na hora, e não tem volta. Leia o que acontece antes de confirmar.',
      ),
    ).toBeVisible();
    await openDeletion();
    expect(screen.queryByText(/Sua foto também/)).toBeNull();
  });

  it('gives the delete button the size of the photo button on a phone (#2060)', async () => {
    renderAccount();

    expect(
      await screen.findByRole('button', { name: m.account_delete_open() }),
    ).toHaveClass('text-sm');
  });

  describe('the password (#2060)', () => {
    const send = () =>
      screen.findByRole('button', {
        name: 'Enviar link para trocar a senha',
      });

    it('says first that every device is signed out, then where the link went', async () => {
      let answer: (value: { error: null }) => void = () => {};
      requestPasswordReset.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const user = userEvent.setup();
      renderAccount();
      const button = await send();
      expect(
        screen.getByText(
          'Ao escolher a nova senha, você sai da conta em todos os aparelhos.',
        ),
      ).toBeVisible();

      await user.click(button);
      expect(button).toHaveAttribute('aria-disabled', 'true');
      await user.click(button);
      answer({ error: null });

      // Not `findByRole`: the spinner is a status too.
      expect(
        await screen.findByText('Enviamos o link para marta@example.test.'),
      ).toHaveAttribute('role', 'status');
      expect(requestPasswordReset).toHaveBeenCalledExactlyOnceWith({
        email: 'marta@example.test',
        redirectTo: `${window.location.origin}/reset-password`,
      });
    });

    it.each([
      {
        status: 429,
        message: 'Muitos pedidos. Espere um minuto e tente de novo.',
      },
      {
        status: 500,
        message: 'Não foi possível enviar o link. Tente de novo.',
      },
    ])('says why nothing was sent on $status', async ({ status, message }) => {
      requestPasswordReset.mockResolvedValue({ error: { status } });
      const user = userEvent.setup();
      renderAccount();

      await user.click(await send());

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
    });
  });

  it('says there is no Church when the person is in none', async () => {
    accountApiMock.getAccountDeletion.mockResolvedValue({
      ...MEMBER,
      churches: [],
    });
    renderAccount();

    await openDeletion();
    expect(await screen.findByText(m.account_delete_no_church())).toBeVisible();
    expect(deleteButton()).toBeDisabled();
  });

  it('shows the block, and hides the form, when something changed since the page opened', async () => {
    accountApiMock.deleteAccount.mockRejectedValue(
      apiError({
        status: 409,
        data: {
          error: 'ACCOUNT_DELETION_REFUSED',
          message: 'Refused',
          refusals: [
            {
              module: 'core',
              reason: 'church-owner',
              churchId: 'church-a',
              churchName: 'Igreja Alfa',
            },
          ],
        },
      }),
    );
    renderAccount();

    const user = await fillConfirmation();
    await user.click(deleteButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(m.account_delete_blocked_changed());
    // The focused button is gone with the form; focus lands on the reason.
    expect(
      screen.getByRole('heading', { name: m.account_delete_blocked_title() }),
    ).toHaveFocus();
    expect(alert).toHaveTextContent(
      m.account_delete_blocked_owner({ churchName: 'Igreja Alfa' }),
    );
    expect(
      screen.queryByLabelText(m.account_delete_password_label()),
    ).toBeNull();
  });

  it('signs out with a short confirmation and clears this browser', async () => {
    localStorage.setItem('my-schedule:u1:church-a:upcoming', '{}');
    localStorage.setItem('notifications:v2:u1:church-a', '[]');
    localStorage.setItem('availability-draft:u1:check-1', '["shift-1"]');
    localStorage.setItem('vite-ui-theme', 'dark');
    accountApiMock.deleteAccount.mockImplementation(async () => {
      // Every session of theirs ended with the account.
      getSession.mockResolvedValue({ data: null });
      return { kind: 'deleted' };
    });
    const { router } = renderAccount();

    const user = await fillConfirmation();
    await user.click(deleteButton());

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByText(m.account_deleted_notice())).toBeVisible();
    expect(accountApiMock.deleteAccount).toHaveBeenCalledWith({
      password: PASSWORD,
    });
    expect(localStorage.getItem('my-schedule:u1:church-a:upcoming')).toBeNull();
    expect(localStorage.getItem('notifications:v2:u1:church-a')).toBeNull();
    expect(localStorage.getItem('availability-draft:u1:check-1')).toBeNull();
    expect(localStorage.getItem('vite-ui-theme')).toBe('dark');
  });

  it('keeps the form closed until asked for, focus into what opened (#2009)', async () => {
    renderAccount();
    const user = userEvent.setup();

    const opener = await screen.findByRole('button', {
      name: m.account_delete_open(),
    });
    expect(screen.getByText(m.account_delete_description())).toBeVisible();
    expect(screen.queryByText('Igreja Alfa')).toBeNull();
    expect(
      screen.queryByLabelText(m.account_delete_password_label()),
    ).toBeNull();

    await user.click(opener);

    expect(
      screen.getByRole('heading', {
        name: m.account_delete_per_church_title(),
      }),
    ).toHaveFocus();
  });

  it('closes again, emptying the password and the word (#2009)', async () => {
    renderAccount();
    const user = await fillConfirmation();

    await user.click(
      screen.getByRole('button', { name: m.account_delete_cancel() }),
    );

    expect(
      screen.getByRole('button', { name: m.account_delete_open() }),
    ).toHaveFocus();
    await openDeletion();
    expect(
      screen.getByLabelText(m.account_delete_password_label()),
    ).toHaveValue('');
    expect(deleteButton()).toBeDisabled();
  });

  it("shows a church's first 5 upcoming shifts, then all the rest (#2009)", async () => {
    const [church] = MEMBER.churches;
    if (!church) throw new Error('one Church');
    accountApiMock.getAccountDeletion.mockResolvedValue({
      ...MEMBER,
      churches: [
        {
          ...church,
          withdrawnAssignments: Array.from({ length: 11 }, (_, index) => ({
            assignmentId: `assignment-${index}`,
            eventName: 'Culto de domingo',
            shiftStart: '2026-12-27T12:00:00Z',
            roleName: 'Violão',
          })),
        },
      ],
    });
    renderAccount();
    await openDeletion();
    const user = userEvent.setup();

    expect(screen.getAllByText(/Culto de domingo/)).toHaveLength(5);
    await user.click(
      screen.getByRole('button', {
        name: m.account_delete_more_shifts_other({ count: 6 }),
      }),
    );
    expect(screen.getAllByText(/Culto de domingo/)).toHaveLength(11);
  });
});
