import { m } from '@church/i18n/messages';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditLogPanel } from '@/features/scheduling/components/builder/audit-log-panel';
import type { CycleBuilderAssignment } from '@/features/scheduling/hooks/use-cycle-builder';
import { startHangingRefetch } from '@/tests/setup/refetch';
import { renderWithProviders } from '@/tests/setup/render';

const getCycleAuditLog = vi.fn();
vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    getCycleAuditLog: (...args: unknown[]) => getCycleAuditLog(...args),
  },
}));

const LOG = {
  items: [
    {
      id: 'audit-1',
      assignmentId: 'assignment-1',
      action: 'created',
      reason: null,
      timestamp: '2030-08-01T10:00:00.000Z',
      actorId: 'actor-1',
    },
  ],
};

function renderPanel(queryClient = new QueryClient()) {
  renderWithProviders(
    <AuditLogPanel
      open
      onOpenChange={vi.fn()}
      assignments={[]}
      cycleId="cycle-1"
      ministryId="ministry-1"
    />,
    { queryClient },
  );
  return queryClient;
}

beforeEach(() => vi.clearAllMocks());

describe('AuditLogPanel loading', () => {
  it('shows a busy skeleton on first load', async () => {
    getCycleAuditLog.mockReturnValue(new Promise(() => undefined));
    renderPanel();
    const loading = await screen.findByRole('status', {
      name: m.builder_ui_audit_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
  });

  it('keeps the entries on screen while a refetch is in flight', async () => {
    getCycleAuditLog.mockResolvedValue(LOG);
    const queryClient = renderPanel();
    expect(await screen.findByText('assignment-1')).toBeInTheDocument();

    await startHangingRefetch({ queryClient, read: getCycleAuditLog });

    expect(screen.getByText('assignment-1')).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: m.builder_ui_audit_loading() }),
    ).toBeNull();
  });
});

describe('AuditLogPanel with deleted accounts', () => {
  it('names a place and an actor whose Person deleted their account as Conta excluída', async () => {
    const held: CycleBuilderAssignment = {
      id: 'assignment-1',
      churchId: 'church-1',
      eventTimeBlockId: 'event-time-block-1',
      shiftId: 'shift-1',
      volunteerId: null,
      roleId: 'role-1',
      shiftRequirementId: 'requirement-role-1',
      status: 'pending',
      assignedAt: '2030-08-01T09:00:00.000Z',
      lateMark: false,
    };
    const [item] = LOG.items;
    getCycleAuditLog.mockResolvedValue({ items: [{ ...item, actorId: null }] });
    renderWithProviders(
      <AuditLogPanel
        open
        onOpenChange={vi.fn()}
        assignments={[held]}
        cycleId="cycle-1"
        ministryId="ministry-1"
      />,
    );

    const name = await screen.findByText(m.person_deleted_account());
    expect(name).toHaveClass('text-muted-foreground');
    expect(screen.queryByText('assignment-1')).toBeNull();
    expect(
      screen.getByText(
        m.builder_ui_audit_by({ actor: m.person_deleted_account() }),
        { exact: false },
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/null/)).toBeNull();
  });
});
