import { m } from '@church/i18n/messages';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VolunteerTransferFlow } from '@/features/core/volunteer-transfer/components/volunteer-transfer-flow';
import { renderWithProviders } from '@/tests/setup/render';

const api = vi.hoisted(() => ({
  getVolunteerTransferPreview: vi.fn(),
  confirmVolunteerTransfer: vi.fn(),
}));
vi.mock('@/utils/api-instances', () => ({ redemptionApi: api }));

beforeEach(() => vi.resetAllMocks());

describe('VolunteerTransferFlow loading', () => {
  it('shows a skeleton, not text, after the pending delay while the preview loads', async () => {
    api.getVolunteerTransferPreview.mockReturnValue(new Promise(() => {}));
    renderWithProviders(
      <VolunteerTransferFlow
        invitationId="inv-1"
        sourceChurchName="Old"
        destinationChurchName="New"
        onContinueAsMember={vi.fn()}
        onTransferred={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: m.volunteer_transfer_move_action() }),
    );
    const region = screen.getByRole('status', {
      name: m.volunteer_transfer_checking(),
    });
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toBeEmptyDOMElement();
    await waitFor(() =>
      expect(region.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
  });

  it('keeps the review shown, with no skeleton, while the preview refetches', async () => {
    const queryClient = new QueryClient();
    api.getVolunteerTransferPreview.mockResolvedValue({
      kind: 'reviewable',
      sourceChurchName: 'Old',
      destinationChurchName: 'New',
      endedMemberships: [{ ministryName: 'Kids' }],
      withdrawnAssignments: [],
    });
    renderWithProviders(
      <VolunteerTransferFlow
        invitationId="inv-1"
        sourceChurchName="Old"
        destinationChurchName="New"
        onContinueAsMember={vi.fn()}
        onTransferred={vi.fn()}
      />,
      { queryClient },
    );
    await userEvent.click(
      screen.getByRole('button', { name: m.volunteer_transfer_move_action() }),
    );
    expect(await screen.findByText('Kids')).toBeVisible();
    api.getVolunteerTransferPreview.mockClear();
    api.getVolunteerTransferPreview.mockReturnValue(new Promise(() => {}));
    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(api.getVolunteerTransferPreview).toHaveBeenCalledTimes(1),
    );
    expect(screen.getByText('Kids')).toBeVisible();
    expect(
      screen.queryByRole('status', { name: m.volunteer_transfer_checking() }),
    ).toBeNull();
  });
});

describe('VolunteerTransferFlow review', () => {
  it("lists the Shifts being withdrawn at the former Church's local time", async () => {
    api.getVolunteerTransferPreview.mockResolvedValue({
      kind: 'reviewable',
      sourceChurchName: 'Old',
      sourceChurchTimezone: 'America/Sao_Paulo',
      destinationChurchName: 'New',
      endedMemberships: [],
      withdrawnAssignments: [
        {
          eventName: 'Culto de domingo',
          eventTimeBlockStart: '2026-09-20T22:00:00.000Z',
          roleName: 'Recepção',
        },
      ],
    });
    renderWithProviders(
      <VolunteerTransferFlow
        invitationId="inv-1"
        sourceChurchName="Old"
        destinationChurchName="New"
        onContinueAsMember={vi.fn()}
        onTransferred={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: m.volunteer_transfer_move_action() }),
    );

    const row = await screen.findByText(/Culto de domingo/);
    expect(row).toHaveTextContent(/19:00/);
    expect(row).not.toHaveTextContent(/22:00/);
  });
});

describe('VolunteerTransferFlow review by Module state', () => {
  async function review(answer: object) {
    api.getVolunteerTransferPreview.mockResolvedValue({
      kind: 'reviewable',
      sourceChurchName: 'Old',
      sourceChurchTimezone: 'America/Sao_Paulo',
      destinationChurchName: 'New',
      endedMemberships: [{ ministryName: 'Kids' }],
      withdrawnAssignments: [],
      ...answer,
    });
    renderWithProviders(
      <VolunteerTransferFlow
        invitationId="inv-1"
        sourceChurchName="Old"
        destinationChurchName="New"
        onContinueAsMember={vi.fn()}
        onTransferred={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: m.volunteer_transfer_move_action() }),
    );
    await screen.findByText('Kids');
  }

  it('says nothing about Assignments while the former Church has Scheduling off, and still asks to acknowledge', async () => {
    await review({ sourceModulesOn: [] });

    expect(document.body).not.toHaveTextContent(/escala/i);
    const next = screen.getByRole('button', {
      name: m.volunteer_transfer_continue(),
    });
    expect(next).toBeDisabled();
    await userEvent.click(
      screen.getByRole('checkbox', {
        name: 'Entendo que essas participações terminam.',
      }),
    );
    expect(next).toBeEnabled();
  });

  it.each([
    ['on', { sourceModulesOn: ['scheduling'] }],
    ['not told, by an older server', {}],
  ])('says that no Assignment is cancelled while it is %s', async (_, answer) => {
    await review(answer);

    expect(
      screen.getByText(m.volunteer_transfer_no_assignments()),
    ).toBeVisible();
    expect(
      screen.getByRole('checkbox', {
        name: m.volunteer_transfer_acknowledge(),
      }),
    ).toBeVisible();
  });
});

describe('VolunteerTransferFlow confirm', () => {
  it.each([
    [429, 'RATE_LIMITED', () => m.error_rate_limited()],
    [403, 'FORBIDDEN', () => m.volunteer_transfer_identity_mismatch()],
    [404, 'INVITATION_UNAVAILABLE', () => m.volunteer_transfer_unavailable()],
  ])('reports a confirm refused with %i %s for what it is, not as a wrong password', async (status, error, text) => {
    const user = userEvent.setup();
    api.getVolunteerTransferPreview.mockResolvedValue({
      kind: 'reviewable',
      sourceChurchName: 'Old',
      destinationChurchName: 'New',
      endedMemberships: [],
      withdrawnAssignments: [],
    });
    api.confirmVolunteerTransfer.mockRejectedValue(
      new AxiosError('refused', String(status), undefined, undefined, {
        status,
        data: { error, message: m.error_rate_limited() },
      } as AxiosResponse),
    );
    renderWithProviders(
      <VolunteerTransferFlow
        invitationId="inv-1"
        sourceChurchName="Old"
        destinationChurchName="New"
        onContinueAsMember={vi.fn()}
        onTransferred={vi.fn()}
      />,
    );
    await user.click(
      screen.getByRole('button', { name: m.volunteer_transfer_move_action() }),
    );
    await user.click(
      await screen.findByRole('checkbox', {
        name: m.volunteer_transfer_acknowledge(),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.volunteer_transfer_continue() }),
    );
    await user.type(
      screen.getByLabelText(m.volunteer_transfer_password_label()),
      'correct horse battery staple',
    );
    await user.type(
      screen.getByLabelText(
        m.volunteer_transfer_type_name({ churchName: 'New' }),
      ),
      'New',
    );
    await user.click(
      screen.getByRole('button', {
        name: m.volunteer_transfer_confirm_title(),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(text());
    const password = screen.getByLabelText(
      m.volunteer_transfer_password_label(),
    );
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(password).toHaveAccessibleDescription(text());
    expect(
      screen.queryByText(m.volunteer_transfer_password_mismatch()),
    ).toBeNull();
  });

  it('says a confirm that got no answer failed, and keeps the button usable (#1578)', async () => {
    const user = userEvent.setup();
    api.getVolunteerTransferPreview.mockResolvedValue({
      kind: 'reviewable',
      sourceChurchName: 'Old',
      destinationChurchName: 'New',
      endedMemberships: [],
      withdrawnAssignments: [],
    });
    api.confirmVolunteerTransfer.mockRejectedValue(
      new AxiosError('Network Error', 'ERR_NETWORK'),
    );
    renderWithProviders(
      <VolunteerTransferFlow
        invitationId="inv-1"
        sourceChurchName="Old"
        destinationChurchName="New"
        onContinueAsMember={vi.fn()}
        onTransferred={vi.fn()}
      />,
    );
    await user.click(
      screen.getByRole('button', { name: m.volunteer_transfer_move_action() }),
    );
    await user.click(
      await screen.findByRole('checkbox', {
        name: m.volunteer_transfer_acknowledge(),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.volunteer_transfer_continue() }),
    );
    await user.type(
      screen.getByLabelText(m.volunteer_transfer_password_label()),
      'correct horse battery staple',
    );
    await user.type(
      screen.getByLabelText(
        m.volunteer_transfer_type_name({ churchName: 'New' }),
      ),
      'New',
    );
    const confirm = screen.getByRole('button', {
      name: m.volunteer_transfer_confirm_title(),
    });
    await user.click(confirm);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.common_generic_error(),
    );
    expect(confirm).toBeEnabled();
  });
});
