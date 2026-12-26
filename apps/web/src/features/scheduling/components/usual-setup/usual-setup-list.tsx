import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import {
  describeUsualSetupEntry,
  formatTimeRange,
  formatWeekday,
} from './usual-setup.utils';
import type { UsualSetupBlock } from './usual-setup.utils.types';
import type {
  TemplateLabelProps,
  UsualSetupListProps,
} from './usual-setup-list.types';
import { RowActions, RowViewAction } from '@/components/row-actions';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  GROUP_INDENT,
  type GroupedRow,
  GroupRowLabel,
  groupedRowProps,
  groupLeaves,
  MobileGroupHeading,
} from '@/components/ui/data-table-groups';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { useUsualSetup } from '@/features/scheduling/components/usual-setup/usual-setup-queries';
import { useMinistryScheduling } from '@/features/scheduling/hooks/use-ministry-scheduling';
import { cn } from '@/lib/utils';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

const USUAL_SETUP_COLUMNS: DataTableColumn[] = [
  { id: 'name', name: m.usual_setup_col_block(), isRowHeader: true },
  { id: 'time', name: m.usual_setup_col_time() },
  { id: 'assignment', name: m.usual_setup_col_assignment() },
  { id: 'actions', name: m.people_column_actions() },
];

/** `Culto de Domingo · Domingo`: the template, its weekday muted. */
function TemplateLabel({ block }: TemplateLabelProps) {
  return (
    <span>
      {block.templateName}
      {block.weekday === null ? null : (
        <span className="font-normal text-muted-foreground">
          {' '}
          · {formatWeekday({ weekday: block.weekday })}
        </span>
      )}
    </span>
  );
}

/** The Usual setup tab: every current Time block and what this Ministry serves there. */
export function UsualSetupList({ ministryId }: UsualSetupListProps) {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const seesTemplates = access.can({
    permission: 'core:event-templates.view',
    record: { churchId },
  });
  const setup = useUsualSetup({ ministryId });
  const scheduling = useMinistryScheduling({ ministryId }).data;
  // One group per template, in order of first appearance: groupLeaves starts a
  // group wherever the key changes, so blocks that arrive apart are gathered first.
  const byTemplate = new Map<string, UsualSetupBlock[]>();
  for (const block of setup.data?.blocks ?? []) {
    const group = byTemplate.get(block.templateId);
    if (group) group.push(block);
    else byTemplate.set(block.templateId, [block]);
  }
  const rows = groupLeaves({
    leaves: [...byTemplate.values()].flat(),
    levels: [(block) => block.templateId],
    leafKey: (block) => block.sourceTemplateTimeBlockId,
  });

  return (
    <section className="space-y-4" aria-label={m.usual_setup_list_label()}>
      <p className="text-muted-foreground text-sm">
        {m.usual_setup_description()}
      </p>
      {scheduling?.state === 'stopping' ? (
        <Alert role="note">
          <AlertDescription>
            <strong>{m.usual_setup_stopping_title()}</strong>{' '}
            {m.usual_setup_stopping_description()}
          </AlertDescription>
        </Alert>
      ) : null}
      {setup.isPending ? (
        <Pending label={m.usual_setup_loading()} className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </Pending>
      ) : setup.isError ? (
        <div className="space-y-2" role="alert">
          <p className="text-muted-foreground">{m.usual_setup_load_failed()}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => setup.refetch()}
          >
            {m.usual_setup_retry()}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="space-y-2" role="status">
          <p className="text-muted-foreground">
            {m.usual_setup_no_templates()}
          </p>
          {seesTemplates ? (
            <Link
              to="/app/event-templates"
              className="text-sm underline underline-offset-2"
            >
              {m.usual_setup_open_event_templates()}
            </Link>
          ) : (
            <p className="text-muted-foreground text-sm">
              {m.usual_setup_no_templates_leader()}
            </p>
          )}
        </div>
      ) : (
        <DataTable<GroupedRow<UsualSetupBlock>>
          aria-label={m.usual_setup_list_label()}
          columns={USUAL_SETUP_COLUMNS}
          items={rows}
          rowId={({ item }) => item.key}
          // Group rows span every column; each underline starts with its row's text.
          {...groupedRowProps<UsualSetupBlock>()}
          renderCell={({ item, column }) => {
            if (item.kind === 'group')
              return (
                <GroupRowLabel
                  item={item}
                  label={<TemplateLabel block={item.leaf} />}
                  name={item.leaf.templateName}
                  collapsible={false}
                />
              );
            const block = item.leaf;
            if (column.id === 'name') {
              return (
                <span
                  className={cn(
                    'flex items-center gap-2',
                    GROUP_INDENT[item.depth],
                  )}
                >
                  {block.label}
                  {block.needsReview ? (
                    <Badge
                      variant="outline"
                      className="border-amber-600/40 text-amber-700 dark:text-amber-500"
                    >
                      {m.usual_setup_needs_review()}
                      <span className="sr-only">
                        {' '}
                        {m.usual_setup_review_fallback()}
                      </span>
                    </Badge>
                  ) : null}
                </span>
              );
            }
            if (column.id === 'time') return formatTimeRange(block);
            if (column.id === 'assignment') {
              return (
                <span data-testid="usual-setup-summary">
                  {describeUsualSetupEntry(block)}
                </span>
              );
            }
            return null;
          }}
          renderMobileCard={({ item }) => {
            if (item.kind === 'group')
              return (
                <MobileGroupHeading
                  item={item}
                  label={<TemplateLabel block={item.leaf} />}
                  collapsible={false}
                  rails={false}
                  // Keeps this list's divider heading: one level, nothing to fold.
                  className="border-b pb-1 font-semibold text-sm"
                />
              );
            const block = item.leaf;
            return (
              <Link
                to="/app/ministries/$ministryId/usual-setup/$blockId"
                params={{
                  ministryId,
                  blockId: block.sourceTemplateTimeBlockId,
                }}
                className="surface-subtle flex items-center gap-3 p-3"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <span className="block font-medium text-sm">
                    {block.label}
                  </span>
                  <span className="block text-muted-foreground text-xs">
                    {formatTimeRange(block)}
                  </span>
                  <span
                    className="block text-sm"
                    data-testid="usual-setup-summary"
                  >
                    {describeUsualSetupEntry(block)}
                  </span>
                  {block.needsReview ? (
                    <span className="block text-amber-700 text-xs dark:text-amber-500">
                      <strong>{m.usual_setup_needs_review()}</strong>{' '}
                      {m.usual_setup_review_fallback()}
                    </span>
                  ) : null}
                </div>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </Link>
            );
          }}
          rowActions={({ item }) => {
            if (item.kind === 'group') return null;
            return (
              <RowActions className="max-md:hidden md:w-full">
                <RowViewAction
                  label={m.row_actions_view_label({ name: item.leaf.label })}
                  render={
                    <Link
                      to="/app/ministries/$ministryId/usual-setup/$blockId"
                      params={{
                        ministryId,
                        blockId: item.leaf.sourceTemplateTimeBlockId,
                      }}
                    />
                  }
                />
              </RowActions>
            );
          }}
        />
      )}
    </section>
  );
}
