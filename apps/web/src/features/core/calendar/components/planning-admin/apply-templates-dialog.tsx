import '@/components/dialog-list-fade.css';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type {
  ApplyTemplatesDialogProps,
  Leftover,
  ReconcileSelectionInput,
  Selection,
} from './apply-templates-dialog.types';
import { describeTemplate } from './planning-admin.utils';
import { TEMPLATE_LIST_QUERY_KEY } from './template-query-keys';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';
import { requestErrorMessage } from '@/shared/utils/request-error-message';
import { adminApi } from '@/utils/api-instances';

/**
 * Entry checks every template, and so does the first list with any when the
 * dialog opened on none. Later lists keep the admin's choices, drop vanished
 * ids and offer new templates unchecked, so a refetch never changes what a
 * click would apply.
 */
function reconcileSelection({
  selection,
  templateIds,
}: ReconcileSelectionInput): Record<string, boolean> {
  const entry = selection === null || Object.keys(selection).length === 0;
  return Object.fromEntries(
    templateIds.map((id) => [id, entry || !!selection[id]]),
  );
}

export function ApplyTemplatesDialog({
  open,
  onOpenChange,
  cycleId,
  selectedCycleName,
}: ApplyTemplatesDialogProps) {
  const queryClient = useQueryClient();
  const { churchTimezone } = useTimezone();
  const [leftovers, setLeftovers] = useState<Leftover[]>([]);
  const templatesQuery = useQuery({
    queryKey: TEMPLATE_LIST_QUERY_KEY,
    queryFn: () => adminApi.listEventTemplates(),
    meta: { showsOwnError: true },
    enabled: open,
    refetchOnWindowFocus: 'always',
  });
  const templates = templatesQuery.data?.templates;
  const [selection, setSelection] = useState<Selection>(null);
  const templatesFetching = templatesQuery.isFetching;
  const templatesFailed = templatesQuery.isError;
  const selectionSeeded = selection !== null;

  useEffect(() => {
    if (!open) {
      setSelection(null);
      setLeftovers([]);
      return;
    }
    // A cached list may predate the entry fetch; wait for the fresh one.
    if (
      templates &&
      (selectionSeeded || (!templatesFetching && !templatesFailed))
    ) {
      setSelection((current) =>
        reconcileSelection({
          selection: current,
          templateIds: templates.map((template) => template.id),
        }),
      );
    }
  }, [open, templates, templatesFetching, templatesFailed, selectionSeeded]);

  function refreshCycle() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['cycle-details', cycleId] }),
      queryClient.invalidateQueries({ queryKey: ['cycles'] }),
    ]);
  }

  const applyMutation = useMutation({
    mutationFn: (templateIds: string[]) =>
      adminApi.applyPlanningTemplates(cycleId, { templateIds }),
    // A refusal may come from a state this page has not seen yet.
    onError: () => refreshCycle(),
    onSuccess: async (counts) => {
      const { generatedEventCount: events, generatedEventTimeBlockCount } =
        counts;
      await refreshCycle();
      toast.success(
        events === 0 && generatedEventTimeBlockCount === 0
          ? m.cycle_apply_nothing_new()
          : m.cycle_apply_added({
              events: pluralMessage({
                count: events,
                one: m.cycle_apply_events_one,
                other: () => m.cycle_apply_events_other({ count: events }),
              }),
              blocks: pluralMessage({
                count: generatedEventTimeBlockCount,
                one: m.cycle_apply_blocks_one,
                other: () =>
                  m.cycle_apply_blocks_other({
                    count: generatedEventTimeBlockCount,
                  }),
              }),
            }),
      );
      // Apply deletes nothing, so the admin sees what to clean up before closing.
      if (counts.leftoverEventTimeBlocks.length > 0) {
        setLeftovers(counts.leftoverEventTimeBlocks);
      } else {
        onOpenChange(false);
      }
    },
  });

  // A reopened dialog must not show the previous attempt's failure.
  const { reset: resetMutation } = applyMutation;
  useEffect(() => {
    if (!open) {
      resetMutation();
    }
  }, [open, resetMutation]);

  const checkedIds = Object.entries(selection ?? {})
    .filter(([, checked]) => checked)
    .map(([id]) => id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[min(64rem,calc(100%-2rem))]">
        <DialogHeader>
          <DialogTitle>{m.cycle_apply_title()}</DialogTitle>
          <DialogDescription>
            {m.cycle_apply_description({ cycleName: selectedCycleName })}
          </DialogDescription>
        </DialogHeader>

        {/* The body is the one scroll area: its lists grow inside it. */}
        <DialogBody className="dialog-list-fade grid gap-4">
          {leftovers.length > 0 ? (
            <div className="space-y-2" data-testid="apply-leftovers">
              <h3 className="font-medium text-sm">
                {m.cycle_apply_leftover_title()}
              </h3>
              <p className="text-muted-foreground text-sm">
                {m.cycle_apply_leftover_description()}
              </p>
              <ul className="space-y-2 text-sm md:grid md:grid-cols-2 md:gap-2 md:space-y-0">
                {leftovers.map((leftover) => (
                  <li
                    key={leftover.eventTimeBlockId}
                    className="surface-subtle workspace-panel"
                    data-testid="apply-leftover-item"
                  >
                    {m.cycle_apply_leftover_item({
                      block: leftover.label ?? '',
                      event: leftover.eventTitle,
                      when: formatInstantRangeOf({
                        start: leftover.startTime,
                        end: leftover.endTime,
                        timeZone: churchTimezone,
                      }),
                      loser: leftover.loserTemplateName,
                      winner: leftover.winnerTemplateName,
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ) : templatesQuery.isError && selection === null ? (
            <div className="space-y-2">
              <p className="text-destructive text-sm" role="alert">
                {m.cycle_apply_load_failed()}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-md:h-11"
                onClick={() => void templatesQuery.refetch()}
              >
                {m.cycle_apply_retry()}
              </Button>
            </div>
          ) : templates === undefined || selection === null ? (
            // Until the entry list seeds the selection, a box would show a
            // state the next render overwrites, so a click could be lost.
            <Pending label={m.cycle_apply_loading()} className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </Pending>
          ) : templates.length === 0 ? (
            <p
              className="text-muted-foreground text-sm"
              data-testid="apply-templates-empty"
            >
              {m.cycle_apply_empty()}{' '}
              {/* A new tab keeps this Cycle; focus refetches the list. */}
              <a
                href="/app/event-templates"
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
                data-testid="apply-templates-setup-link"
              >
                {m.cycle_apply_empty_link()}
                <span className="sr-only"> {m.sectors_opens_new_tab()}</span>
              </a>
            </p>
          ) : (
            <div className="space-y-3 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {templates.map((template) => (
                <Label
                  key={template.id}
                  className="surface-subtle workspace-panel cursor-pointer items-start gap-3"
                  data-testid="apply-template-option"
                >
                  <Checkbox
                    className="mt-0.5 shrink-0"
                    data-testid="template-select-checkbox"
                    checked={selection?.[template.id] ?? false}
                    onCheckedChange={(checked) =>
                      setSelection((current) => ({
                        ...current,
                        [template.id]: checked === true,
                      }))
                    }
                  />
                  <div className="space-y-1">
                    <div className="font-medium">{template.name}</div>
                    <div className="text-muted-foreground text-xs">
                      {describeTemplate({ template, locale: getLocale() })}
                    </div>
                  </div>
                </Label>
              ))}
            </div>
          )}

          {applyMutation.error && (
            <div
              className="text-destructive text-sm"
              data-testid="apply-templates-error"
            >
              {requestErrorMessage(applyMutation.error)}
            </div>
          )}
        </DialogBody>

        <DialogFooter showCloseButton={leftovers.length === 0}>
          {leftovers.length > 0 ? (
            <Button
              type="button"
              data-testid="apply-leftovers-close"
              onClick={() => onOpenChange(false)}
            >
              {m.cycle_apply_leftover_close()}
            </Button>
          ) : (
            <Button
              type="button"
              data-testid="apply-templates-button"
              disabled={checkedIds.length === 0 || applyMutation.isPending}
              onClick={() => applyMutation.mutate(checkedIds)}
            >
              {applyMutation.isPending ? <Spinner /> : null}
              {applyMutation.isPending
                ? m.cycle_apply_submitting()
                : m.cycle_apply_submit()}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
