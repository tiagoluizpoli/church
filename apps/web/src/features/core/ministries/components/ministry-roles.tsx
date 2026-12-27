import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import type {
  ArchiveRoleDialogProps,
  MinistryRole,
  MinistryRolesProps,
  NameDialog,
  RoleActionsProps,
  SaveInput,
} from './ministry-roles.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { RowActions, RowActionsMenu } from '@/components/row-actions';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { DialogFooter } from '@/components/ui/dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import {
  type ArchiveBlocker,
  ArchiveBlockerList,
  ArchiveRemovableWarning,
  archiveBlockersOf,
  archiveRemovableOf,
  type RemovableArchiveUse,
  useArchiveDialogClass,
} from '@/features/core/ministries/components/archive-blockers';
import { MinistryNameForm } from '@/features/core/ministries/components/ministry-name-form';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import {
  invalidateRoleReads,
  useMinistryRoles,
} from '@/shared/queries/role-queries';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';
import { adminApi } from '@/utils/api-instances';

/** The Ministry's active Role registry, for ChurchAdmins and its leaders. */
/** No page of its own, so no eye: the ⋯ menu alone, Arquivar last. */
function RoleActions({ role, onRename, onArchive }: RoleActionsProps) {
  return (
    <RowActions>
      <RowActionsMenu label={m.row_actions_menu_label({ name: role.name })}>
        <DropdownMenuItem className="min-h-11 md:min-h-0" onClick={onRename}>
          {m.ministry_roles_rename()}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11 md:min-h-0"
          variant="destructive"
          onClick={onArchive}
        >
          {m.ministry_roles_archive()}
        </DropdownMenuItem>
      </RowActionsMenu>
    </RowActions>
  );
}

export function MinistryRoles({ ministryId }: MinistryRolesProps) {
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const roles = useMinistryRoles({ ministryId });
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [archiving, setArchiving] = useState<MinistryRole | null>(null);

  const refresh = () =>
    invalidateRoleReads({ queryClient, churchId, ministryId });

  const save = async ({ name }: SaveInput) => {
    if (nameDialog?.mode === 'rename') {
      await adminApi.renameMinistryRole(ministryId, nameDialog.role.id, {
        name,
      });
      toast.success(m.ministry_roles_renamed_toast());
    } else {
      await adminApi.createMinistryRole(ministryId, { name });
      toast.success(m.ministry_roles_added_toast());
    }
    await refresh();
    setNameDialog(null);
  };

  return (
    <section className="surface-panel space-y-4 p-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-semibold text-lg">{m.ministry_tab_roles()}</h2>
        <Button
          type="button"
          className="max-md:min-h-11"
          onClick={() => setNameDialog({ mode: 'add' })}
        >
          {m.ministry_roles_add()}
        </Button>
      </div>
      {roles.isError ? (
        <div className="space-y-2" role="alert">
          <p className="text-destructive text-sm">
            {m.ministry_roles_load_failed()}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => roles.refetch()}
          >
            {m.ministries_retry()}
          </Button>
        </div>
      ) : (
        <DataTable<MinistryRole>
          aria-label={m.ministry_roles_list_label()}
          columns={[
            {
              id: 'name',
              name: m.ministry_tab_roles(),
              isRowHeader: true,
            },
            {
              id: 'actions',
              name: m.people_column_actions(),
            },
          ]}
          items={roles.data?.roles ?? []}
          isLoading={roles.isLoading}
          rowId={({ item }) => item.id}
          renderMobileCard={({ item }) => (
            <div className="flex items-center justify-between gap-2">
              <span data-testid="role-name" className="text-sm">
                {item.name}
              </span>
              <RoleActions
                role={item}
                onRename={() => setNameDialog({ mode: 'rename', role: item })}
                onArchive={() => setArchiving(item)}
              />
            </div>
          )}
          renderCell={({ item, column }) =>
            column.id === 'actions' ? (
              <RoleActions
                role={item}
                onRename={() => setNameDialog({ mode: 'rename', role: item })}
                onArchive={() => setArchiving(item)}
              />
            ) : (
              <span data-testid="role-name">{item.name}</span>
            )
          }
          emptyContent={
            <p className="text-muted-foreground text-sm" role="status">
              {m.ministry_roles_empty()}
            </p>
          }
        />
      )}
      <ResponsiveFormSurface
        open={nameDialog !== null}
        onOpenChange={(open) => {
          if (!open) setNameDialog(null);
        }}
        title={
          nameDialog?.mode === 'rename'
            ? m.ministry_roles_rename_title()
            : m.ministry_roles_add_title()
        }
        description={
          nameDialog?.mode === 'add'
            ? m.ministry_roles_add_description()
            : undefined
        }
      >
        {nameDialog ? (
          <MinistryNameForm
            initialName={
              nameDialog.mode === 'rename' ? nameDialog.role.name : ''
            }
            autoFocus
            onSave={save}
            renderActions={({ pending }) => (
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setNameDialog(null)}
                >
                  {m.ministries_cancel()}
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending ? <Spinner /> : null}
                  {nameDialog.mode === 'rename'
                    ? m.ministry_roles_rename_submit()
                    : m.ministry_roles_add_submit()}
                </Button>
              </DialogFooter>
            )}
          />
        ) : null}
      </ResponsiveFormSurface>
      {archiving ? (
        <ArchiveRoleDialog
          ministryId={ministryId}
          role={archiving}
          onArchived={refresh}
          onClose={() => setArchiving(null)}
        />
      ) : null}
    </section>
  );
}

/** Confirms the archive; a refusal stays open with its blocking locations. */
function ArchiveRoleDialog({
  ministryId,
  role,
  onArchived,
  onClose,
}: ArchiveRoleDialogProps) {
  const [pending, setPending] = useState(false);
  const [blockers, setBlockers] = useState<ArchiveBlocker[]>();
  const [removable, setRemovable] = useState<RemovableArchiveUse[]>();
  // Set when the Lock refused it: nothing to change first, so the server's sentence heads the list.
  const [lockedMessage, setLockedMessage] = useState<string>();
  const className = useArchiveDialogClass({ blockers, removable });
  const [failed, setFailed] = useState(false);

  const confirm = async () => {
    setPending(true);
    setFailed(false);
    try {
      // Sent only once the warning named what it removes.
      await adminApi.archiveMinistryRole(ministryId, role.id, {
        confirmRemoval: removable !== undefined,
      });
      toast.success(m.ministry_roles_archived_toast());
      await onArchived();
      onClose();
    } catch (error) {
      const toRemove = archiveRemovableOf({ error });
      const found = toRemove ? undefined : archiveBlockersOf({ error });
      setRemovable(toRemove);
      setBlockers(found);
      const isLocked = requestErrorCode({ error }) === 'SCHEDULING_READ_ONLY';
      setLockedMessage(isLocked ? requestErrorMessage(error) : undefined);
      setFailed(!toRemove && !found);
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <AlertDialogContent className={className}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {m.ministry_roles_archive_title({ name: role.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {m.ministry_roles_archive_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {removable ? (
          <ArchiveRemovableWarning item="role" removable={removable} />
        ) : null}
        {blockers ? (
          <ArchiveBlockerList
            item="role"
            heading={lockedMessage ?? m.ministry_roles_archive_blocked()}
            blockers={blockers}
          />
        ) : null}
        {failed ? (
          <p className="text-destructive text-sm" role="alert">
            {m.ministry_roles_archive_failed()}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            {m.ministries_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={confirm}
          >
            {pending ? <Spinner /> : null}
            {pending
              ? m.ministry_roles_archiving()
              : removable
                ? m.ministry_item_remove_and_archive()
                : m.ministry_roles_archive_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
