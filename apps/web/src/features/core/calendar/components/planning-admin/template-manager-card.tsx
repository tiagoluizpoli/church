import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import type { TemplateLibraryTableRow } from './planning-admin.types';
import { toTemplateLibraryTableRow } from './planning-admin.utils';
import { TemplateDeleteDialog } from './template-delete-dialog';
import { TemplatePrecedencesDialog } from './template-precedences-dialog';
import { TEMPLATE_LIST_QUERY_KEY } from './template-query-keys';
import {
  RowActions,
  RowActionsMenu,
  RowViewAction,
} from '@/components/row-actions';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { RetryAlert } from '@/shared/components/retry-alert';
import { adminApi } from '@/utils/api-instances';

const NEW_TEMPLATE_SIZE = 'min-h-11 md:min-h-0';

function templateTableColumns(): DataTableColumn[] {
  return [
    { id: 'name', name: m.event_templates_column_name(), isRowHeader: true },
    { id: 'weekday', name: m.event_templates_column_weekday() },
    { id: 'blocks', name: m.event_templates_column_blocks() },
    { id: 'actions', name: m.event_templates_column_actions() },
  ];
}

function PublicBadge() {
  return <Badge variant="secondary">{m.event_templates_block_public()}</Badge>;
}

interface TemplateRowActionsProps {
  templateId: string;
  templateName: string;
  onPrecedences: () => void;
  onDelete: () => void;
  /** Only one copy (the mobile card) carries test ids; both are in the DOM. */
  withTestIds?: boolean;
}

/** The eye opens the template's editor; the ⋯ menu holds Precedências, then Excluir last. */
function TemplateRowActions({
  templateId,
  templateName,
  onPrecedences,
  onDelete,
  withTestIds,
}: TemplateRowActionsProps) {
  return (
    <RowActions className="max-md:ml-auto md:w-full">
      <RowViewAction
        label={m.row_actions_view_label({ name: templateName })}
        render={
          <Link
            to="/app/event-templates/$templateId"
            params={{ templateId }}
            data-testid={withTestIds ? 'edit-template-button' : undefined}
          />
        }
      />
      <RowActionsMenu label={m.row_actions_menu_label({ name: templateName })}>
        <DropdownMenuItem
          className="min-h-11 md:min-h-0"
          data-testid={withTestIds ? 'template-precedences-button' : undefined}
          onClick={onPrecedences}
        >
          {m.event_templates_precedences()}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11 md:min-h-0"
          variant="destructive"
          data-testid={withTestIds ? 'delete-template-button' : undefined}
          onClick={onDelete}
        >
          {m.event_templates_delete()}
        </DropdownMenuItem>
      </RowActionsMenu>
    </RowActions>
  );
}

export function TemplateManagerCard() {
  const templatesQuery = useQuery({
    queryKey: TEMPLATE_LIST_QUERY_KEY,
    queryFn: () => adminApi.listEventTemplates(),
    meta: { showsOwnError: true },
  });
  const templates = templatesQuery.data?.templates ?? [];
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const deleteTarget = templates.find(({ id }) => id === deleteTargetId);
  const [precedencesTargetId, setPrecedencesTargetId] = useState<string | null>(
    null,
  );
  const precedencesTarget = templates.find(
    ({ id }) => id === precedencesTargetId,
  );

  const rows: TemplateLibraryTableRow[] = templates.map((template) =>
    toTemplateLibraryTableRow({ template, locale: getLocale() }),
  );

  return (
    <Card className="surface-panel">
      <CardHeader className="items-center">
        <CardTitle>{m.event_templates_library_title()}</CardTitle>
        <CardAction>
          <Link
            to="/app/event-templates/new"
            data-testid="new-template-button"
            className={cn(buttonVariants(), NEW_TEMPLATE_SIZE)}
          >
            {m.event_templates_new()}
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {templatesQuery.isError ? (
          <RetryAlert
            message={m.event_templates_load_failed()}
            testId="templates-load-error"
            onRetry={() => templatesQuery.refetch()}
          />
        ) : (
          <DataTable<TemplateLibraryTableRow>
            aria-label={m.event_templates_library_title()}
            columns={templateTableColumns()}
            items={rows}
            rowId={({ item }) => item.id}
            isLoading={templatesQuery.isLoading}
            emptyContent={
              <div className="flex flex-col items-start gap-3">
                <p className="text-muted-foreground text-sm">
                  {m.event_templates_empty()}
                </p>
                <Link
                  to="/app/event-templates/new"
                  data-testid="empty-new-template-button"
                  className={cn(buttonVariants(), NEW_TEMPLATE_SIZE)}
                >
                  {m.event_templates_new()}
                </Link>
              </div>
            }
            renderCell={({ item, column }) => (
              <>
                {column.id === 'name' ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {item.name}
                    {item.publicBlockCount > 0 ? <PublicBadge /> : null}
                  </span>
                ) : null}
                {column.id === 'weekday' ? item.weekday : null}
                {column.id === 'blocks' ? item.blockCount : null}
                {column.id === 'actions' ? (
                  <TemplateRowActions
                    templateId={item.id}
                    templateName={item.name}
                    onPrecedences={() => setPrecedencesTargetId(item.id)}
                    onDelete={() => setDeleteTargetId(item.id)}
                  />
                ) : null}
              </>
            )}
            renderMobileCard={({ item }) => (
              <div
                className="surface-subtle workspace-panel flex flex-wrap items-center gap-x-3 gap-y-2"
                data-testid="saved-template-row"
              >
                <div className="min-w-0 flex-1 basis-40 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 break-words font-medium">
                    {item.name}
                    {item.publicBlockCount > 0 ? <PublicBadge /> : null}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {item.description}
                  </div>
                </div>
                <TemplateRowActions
                  templateId={item.id}
                  templateName={item.name}
                  onPrecedences={() => setPrecedencesTargetId(item.id)}
                  onDelete={() => setDeleteTargetId(item.id)}
                  withTestIds
                />
              </div>
            )}
          />
        )}
        {deleteTarget ? (
          <TemplateDeleteDialog
            templateId={deleteTarget.id}
            templateName={deleteTarget.name}
            publicBlockCount={deleteTarget.publicBlockCount}
            onClose={() => setDeleteTargetId(null)}
            onDeleted={() => setDeleteTargetId(null)}
          />
        ) : null}
        {precedencesTarget ? (
          <TemplatePrecedencesDialog
            templateId={precedencesTarget.id}
            templateName={precedencesTarget.name}
            onClose={() => setPrecedencesTargetId(null)}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
