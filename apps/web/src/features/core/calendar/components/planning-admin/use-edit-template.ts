import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  createTemplateFormFromTemplate,
  toTemplateRequestBody,
} from './planning-admin.utils';
import {
  TEMPLATE_LIST_QUERY_KEY,
  templateDetailQueryKey,
  templateUsageQueryKey,
} from './template-query-keys';
import type {
  RemovedBlockUsage,
  UseEditTemplateInput,
  UseEditTemplateResult,
} from './use-edit-template.types';
import { useTemplateCollisions } from './use-template-collisions';
import { toSaveRefusal, useTemplateForm } from './use-template-form';
import { useTemplateLeaveGuard } from './use-template-leave-guard';
import { useCalendarChangeReads } from '@/shared/components/calendar-change-reads';
import { adminApi } from '@/utils/api-instances';

export type {
  RemovedBlockUsage,
  UseEditTemplateInput,
  UseEditTemplateResult,
} from './use-edit-template.types';

/**
 * Edit-page state prefilled from the scoped detail read. Save sends the
 * complete desired state with persisted block ids (an unchanged form only
 * returns to the list); when persisted blocks were
 * removed it first reads fresh usage and asks for confirmation if any removed
 * block still carries Usual setup.
 */
export function useEditTemplate({
  template,
}: UseEditTemplateInput): UseEditTemplateResult {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { templateChanged } = useCalendarChangeReads();
  const templateId = template.id;
  const { form, dirty, setRefusal, fields } = useTemplateForm({
    initialForm: () => createTemplateFormFromTemplate({ template }),
  });
  const [confirmation, setConfirmation] = useState<RemovedBlockUsage[] | null>(
    null,
  );

  const collisions = useTemplateCollisions();

  const removedBlocks = template.blocks.filter(
    (block) => !form.blocks.some((draft) => draft.persistedId === block.id),
  );

  const save = useMutation({
    mutationFn: () =>
      adminApi.updateEventTemplate(
        templateId,
        toTemplateRequestBody({ form, precedences: collisions.precedences }),
      ),
    onSuccess: async () => {
      setConfirmation(null);
      const ownReads = [
        TEMPLATE_LIST_QUERY_KEY,
        templateDetailQueryKey({ templateId }),
        templateUsageQueryKey({ templateId }),
      ].map((queryKey) => ({ queryKey }));
      await Promise.all(
        [...ownReads, ...templateChanged].map((filters) =>
          queryClient.invalidateQueries(filters),
        ),
      );
      toast.success(m.event_templates_updated_toast());
      leaveGuard.markSaved();
      await navigate({ to: '/app/event-templates', replace: true });
    },
    onError: (error) => {
      setConfirmation(null);
      if (!collisions.handleError(error)) {
        setRefusal(toSaveRefusal({ error }));
      }
    },
  });

  // Counts are an advisory current read: always fetched fresh, never assumed zero.
  const usageCheck = useMutation({
    mutationFn: () =>
      queryClient.fetchQuery({
        queryKey: templateUsageQueryKey({ templateId }),
        queryFn: () => adminApi.getEventTemplateUsage(templateId),
        meta: { showsOwnError: true },
        staleTime: 0,
      }),
    onSuccess: (usage) => {
      const used = removedBlocks
        .map((block) => ({
          blockId: block.id,
          label: block.label,
          ministryCount:
            usage.blocks.find((entry) => entry.blockId === block.id)
              ?.ministryCount ?? 0,
        }))
        .filter((block) => block.ministryCount > 0);
      if (used.length > 0) {
        setConfirmation(used);
      } else {
        save.mutate();
      }
    },
  });

  const pending = save.isPending || usageCheck.isPending;
  const leaveGuard = useTemplateLeaveGuard({ dirty, pending });

  function onSave() {
    if (pending) return;
    setRefusal({});
    if (!dirty) {
      // Nothing to send: leave as Cancel would, never claiming an update.
      void navigate({ to: '/app/event-templates', replace: true });
      return;
    }
    if (removedBlocks.length === 0) {
      save.mutate();
    } else {
      usageCheck.mutate();
    }
  }

  return {
    ...fields,
    mode: 'edit',
    leaveBlocker: leaveGuard.blocker,
    pending,
    onSave,
    usageFailed: usageCheck.isError,
    confirmation,
    onConfirmRemoval: () => save.mutate(),
    onCancelRemoval: () => setConfirmation(null),
    collisionDialog: {
      ...collisions.dialog,
      pending: save.isPending,
      onConfirm: () => {
        collisions.dialog.onCancel();
        save.mutate();
      },
    },
  };
}
