import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { MinistryNameDialog } from '@/features/core/ministries/components/ministry-name-dialog';
import { useMediaQuery } from '@/hooks/use-media-query';
import { invalidateMinistryReads } from '@/shared/queries/ministry-queries';
import { adminApi } from '@/utils/api-instances';

interface SaveInput {
  name: string;
}

/** Name-only creation; success opens the new Ministry's Sectors tab. */
export function CreateMinistryDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isMobile = useMediaQuery('(max-width: 767px)');

  const create = async ({ name }: SaveInput) => {
    const ministry = await adminApi.createMinistry({ name });
    await invalidateMinistryReads({ queryClient });
    toast.success(m.ministry_created_toast());
    setOpen(false);
    await navigate({
      to: '/app/ministries/$ministryId/sectors',
      params: { ministryId: ministry.id },
    });
  };

  return (
    <>
      <Button
        type="button"
        size={isMobile ? 'touch' : 'default'}
        onClick={() => setOpen(true)}
      >
        {m.ministries_new()}
      </Button>
      <MinistryNameDialog
        open={open}
        onClose={() => setOpen(false)}
        title={m.ministries_create_title()}
        description={m.ministries_create_description()}
        submitLabel={m.ministries_create_submit()}
        initialName=""
        onSave={create}
      />
    </>
  );
}
