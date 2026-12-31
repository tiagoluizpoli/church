import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useState } from 'react';
import { toast } from 'sonner';
import type {
  ArchiveSectorDialogProps,
  Dialogs,
  Refusal,
  SaveInput,
  Sector,
  SectorActionsProps,
  SectorRegistryProps,
} from './sector-registry.types';
import { RowActions, RowActionsMenu } from '@/components/row-actions';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import {
  ArchiveBlockerList,
  ArchiveRemovableWarning,
  archiveBlockersOf,
  archiveRemovableOf,
  useArchiveDialogClass,
} from '@/features/core/ministries/components/archive-blockers';
import { MinistryNameDialog } from '@/features/core/ministries/components/ministry-name-dialog';
import type { ArchiveSector409 } from '@/infrastructure/api/churchAPI.schemas';
import {
  invalidateSectorReads,
  useSectorList,
} from '@/shared/queries/ministry-queries';
import { adminApi } from '@/utils/api-instances';

/** No page of its own, so no eye: the ⋯ menu alone, Arquivar last. */
function SectorActions({ sector, onAction }: SectorActionsProps) {
  return (
    <RowActions>
      <RowActionsMenu label={m.row_actions_menu_label({ name: sector.name })}>
        <DropdownMenuItem
          className="min-h-11 md:min-h-0"
          onClick={() => onAction({ kind: 'rename', sector })}
        >
          {m.sectors_rename()}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11 md:min-h-0"
          variant="destructive"
          onClick={() =>
            onAction({ kind: 'archive', sector, alternative: false })
          }
        >
          {m.sectors_archive()}
        </DropdownMenuItem>
      </RowActionsMenu>
    </RowActions>
  );
}

export function SectorRegistry({ ministryId }: SectorRegistryProps) {
  const queryClient = useQueryClient();
  const sectors = useSectorList({ ministryId });
  const [dialog, setDialog] = useState<Dialogs>({ kind: 'none' });
  const close = () => setDialog({ kind: 'none' });

  const add = async ({ name }: SaveInput) => {
    await adminApi.createSector(ministryId, { name });
    await invalidateSectorReads({ queryClient });
    toast.success(m.sectors_added_toast());
    close();
  };

  const rename =
    (sector: Sector) =>
    async ({ name }: SaveInput) => {
      await adminApi.renameSector(ministryId, sector.id, { name });
      await invalidateSectorReads({ queryClient });
      toast.success(m.sectors_renamed_toast());
      close();
    };

  return (
    <section className="surface-panel space-y-4 p-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-semibold text-lg">{m.ministry_tab_sectors()}</h2>
        <Button
          type="button"
          className="max-md:min-h-11"
          onClick={() => setDialog({ kind: 'add' })}
        >
          {m.sectors_add()}
        </Button>
      </div>
      {sectors.isError ? (
        <div className="space-y-2" role="alert">
          <p className="text-destructive text-sm">{m.sectors_load_failed()}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => sectors.refetch()}
          >
            {m.ministries_retry()}
          </Button>
        </div>
      ) : (
        <DataTable<Sector>
          aria-label={m.ministry_tab_sectors()}
          columns={[
            {
              id: 'name',
              name: m.ministry_tab_sectors(),
              isRowHeader: true,
            },
            {
              id: 'actions',
              name: m.people_column_actions(),
            },
          ]}
          items={sectors.data?.sectors ?? []}
          isLoading={sectors.isPending}
          rowId={({ item }) => item.id}
          renderCell={({ item, column }) =>
            column.id === 'actions' ? (
              <SectorActions sector={item} onAction={setDialog} />
            ) : (
              <span data-testid="sector-name">{item.name}</span>
            )
          }
          renderMobileCard={({ item }) => (
            <div className="flex items-center justify-between gap-2">
              <span data-testid="sector-name" className="text-sm">
                {item.name}
              </span>
              <SectorActions sector={item} onAction={setDialog} />
            </div>
          )}
          emptyContent={
            <p className="text-muted-foreground text-sm" role="status">
              {m.ministry_sectors_empty()}
            </p>
          }
        />
      )}

      <MinistryNameDialog
        open={dialog.kind === 'add'}
        onClose={close}
        title={m.sectors_add()}
        description={m.sectors_add_description()}
        submitLabel={m.sectors_add_submit()}
        initialName=""
        onSave={add}
      />
      {dialog.kind === 'rename' ? (
        <MinistryNameDialog
          open
          onClose={close}
          title={m.sectors_rename_title()}
          submitLabel={m.sectors_rename_submit()}
          notice={
            <Alert>
              <AlertTitle>{m.sectors_rename_warning_title()}</AlertTitle>
              <AlertDescription>{m.sectors_rename_warning()}</AlertDescription>
            </Alert>
          }
          otherAction={{
            label: m.sectors_archive_instead(),
            onClick: () =>
              setDialog({
                kind: 'archive',
                sector: dialog.sector,
                alternative: true,
              }),
          }}
          initialName={dialog.sector.name}
          onSave={rename(dialog.sector)}
        />
      ) : null}

      {dialog.kind === 'archive' ? (
        <ArchiveSectorDialog
          key={dialog.sector.id}
          ministryId={ministryId}
          sector={dialog.sector}
          alternative={dialog.alternative}
          onClose={close}
          onArchived={() =>
            setDialog(dialog.alternative ? { kind: 'add' } : { kind: 'none' })
          }
        />
      ) : null}
    </section>
  );
}

/** Confirmation, then the guarded archive; a blocker keeps the Sector as it is. */
function ArchiveSectorDialog({
  ministryId,
  sector,
  alternative,
  onClose,
  onArchived,
}: ArchiveSectorDialogProps) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [refused, setRefused] = useState<Refusal>();
  const className = useArchiveDialogClass({
    blockers: refused?.blockers,
    removable: refused?.removable,
  });

  const archive = async () => {
    setPending(true);
    try {
      // Sent only once the warning named what it removes.
      await adminApi.archiveSector(ministryId, sector.id, {
        confirmRemoval: refused?.removable !== undefined,
      });
      await invalidateSectorReads({ queryClient });
      toast.success(m.sectors_archived_toast());
      onArchived();
    } catch (error) {
      const response = isAxiosError<ArchiveSector409>(error)
        ? error.response
        : undefined;
      const refusedByRule =
        response && response.status >= 400 && response.status < 500;
      const removable = archiveRemovableOf({ error });
      if (removable) {
        setRefused({ message: '', retryable: true, blockers: [], removable });
        return;
      }
      setRefused({
        message:
          (refusedByRule && response.data?.message) ||
          m.sectors_archive_failed(),
        retryable: !refusedByRule,
        blockers: archiveBlockersOf({ error }) ?? [],
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent className={className}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {m.sectors_archive_title({ name: sector.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {alternative
              ? m.sectors_archive_and_create_description()
              : m.sectors_archive_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {refused?.removable ? (
          <ArchiveRemovableWarning
            item="sector"
            removable={refused.removable}
          />
        ) : refused ? (
          refused.blockers.length > 0 ? (
            <ArchiveBlockerList
              item="sector"
              heading={refused.message}
              blockers={refused.blockers}
            />
          ) : (
            <p className="text-destructive text-sm" role="alert">
              {refused.message}
            </p>
          )
        ) : null}
        <AlertDialogFooter>
          {refused && !refused.retryable ? (
            <AlertDialogCancel>{m.sectors_close()}</AlertDialogCancel>
          ) : (
            <>
              <AlertDialogCancel disabled={pending}>
                {m.ministries_cancel()}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={pending}
                onClick={archive}
              >
                {pending ? <Spinner /> : null}
                {pending
                  ? m.sectors_archiving()
                  : refused?.removable
                    ? m.ministry_item_remove_and_archive()
                    : alternative
                      ? m.sectors_archive_and_create_confirm()
                      : m.sectors_archive_confirm()}
              </AlertDialogAction>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
