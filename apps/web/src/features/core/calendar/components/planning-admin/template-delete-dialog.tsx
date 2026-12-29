import { m } from '@church/i18n/messages';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  TEMPLATE_LIST_QUERY_KEY,
  templateDetailQueryKey,
  templateUsageQueryKey,
} from './template-query-keys';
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
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useCalendarChangeReads } from '@/shared/components/calendar-change-reads';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { invalidateEventGroupsReads } from '@/shared/queries/ministry-queries';
import { pluralMessage } from '@/shared/utils/plural';
import { adminApi } from '@/utils/api-instances';

export interface TemplateDeleteDialogProps {
  /** Mount only while a delete is being attempted, so each attempt reads fresh usage. */
  templateId: string;
  templateName: string;
  /** Public blocks the deletion removes from the Church Programme. */
  publicBlockCount: number;
  onClose: () => void;
  onDeleted: () => void;
}

/** Confirms deletion with the distinct-Ministry count; never deletes on an unread count. */
export function TemplateDeleteDialog({
  templateId,
  templateName,
  publicBlockCount,
  onClose,
  onDeleted,
}: TemplateDeleteDialogProps) {
  const queryClient = useQueryClient();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const { templateChanged } = useCalendarChangeReads();
  const usage = useQuery({
    queryKey: templateUsageQueryKey({ templateId }),
    queryFn: () => adminApi.getEventTemplateUsage(templateId),
    staleTime: 0,
    gcTime: 0,
    meta: { showsOwnError: true },
    refetchOnMount: 'always',
  });
  const remove = useMutation({
    mutationFn: () => adminApi.deleteEventTemplate(templateId),
    onSuccess: async () => {
      for (const queryKey of [
        templateDetailQueryKey({ templateId }),
        templateUsageQueryKey({ templateId }),
      ]) {
        queryClient.removeQueries({ queryKey });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: TEMPLATE_LIST_QUERY_KEY }),
        ...templateChanged.map((filters) =>
          queryClient.invalidateQueries(filters),
        ),
        // The deletion cascades out of every Ministry's Event groups.
        invalidateEventGroupsReads({ queryClient }),
      ]);
      toast.success(m.event_templates_deleted_toast());
      onDeleted();
    },
  });

  const count = usage.data?.ministryCount ?? 0;
  const usageReady = usage.isSuccess && !usage.isFetching;

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !remove.isPending) onClose();
      }}
    >
      <AlertDialogContent data-testid="template-delete-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {m.event_templates_delete_title({ name: templateName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {schedulingOff
              ? m.event_templates_delete_description_scheduling_off()
              : m.event_templates_delete_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {publicBlockCount > 0 ? (
          <p className="text-sm" data-testid="template-delete-public-count">
            {pluralMessage({
              count: publicBlockCount,
              one: m.event_templates_delete_public_count_one,
              other: () =>
                m.event_templates_delete_public_count_other({
                  count: publicBlockCount,
                }),
            })}
          </p>
        ) : null}
        {usage.isError ? (
          <RetryAlert
            message={m.event_templates_delete_usage_failed()}
            testId="template-delete-usage-error"
            onRetry={() => usage.refetch()}
          />
        ) : usage.isSuccess ? (
          count > 0 ? (
            <p className="text-sm" data-testid="template-delete-count">
              {pluralMessage({
                count,
                one: m.event_templates_delete_count_one,
                other: () => m.event_templates_delete_count_other({ count }),
              })}
            </p>
          ) : null
        ) : (
          <Pending
            label={m.event_templates_delete_usage_loading()}
            className="space-y-2"
          >
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </Pending>
        )}
        {remove.isError ? (
          <p
            className="text-destructive text-sm"
            role="alert"
            data-testid="template-delete-error"
          >
            {m.event_templates_delete_failed()}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>
            {m.event_templates_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={!usageReady || remove.isPending}
            data-testid="confirm-template-delete-button"
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? <Spinner /> : null}
            {m.event_templates_delete_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
