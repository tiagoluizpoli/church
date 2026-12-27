import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import {
  CycleFormDialog,
  type CycleFormSubmitInput,
  type CycleFormValues,
} from './cycle-form-dialog';
import { adminApi } from '@/utils/api-instances';

interface NewCycleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The suggested days; the name follows the start month until typed. */
  initialValues?: CycleFormValues;
}

/** Creates a Cycle, refreshes the list and its detail, and opens the new Cycle. */
export function NewCycleDialog({
  open,
  onOpenChange,
  initialValues,
}: NewCycleDialogProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function createCycle({ values }: CycleFormSubmitInput) {
    const cycle = await adminApi.createCycle(values);
    toast.success(m.cycles_created());
    // Closed first: the refreshed list moves the suggested days to the month
    // after, which would show in the open form.
    onOpenChange(false);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['cycles'] }),
      queryClient.invalidateQueries({ queryKey: ['cycle-details', cycle.id] }),
    ]);
    await navigate({
      to: '/app/cycles/$cycleId',
      params: { cycleId: cycle.id },
    });
  }

  return (
    <CycleFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.cycles_form_title_new()}
      description={m.cycles_form_description_new()}
      submitLabel={m.cycles_form_submit_new()}
      refusesEndedCycle
      initialValues={initialValues}
      onSubmit={createCycle}
    />
  );
}
