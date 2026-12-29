import { m } from '@church/i18n/messages';
import { useId, useState } from 'react';
import type { MinistryNameDialogProps } from './ministry-name-dialog.types';
import { MinistryNameForm } from './ministry-name-form';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

/** The one window that names a Ministry, a Sector or a Role, new or renamed. */
export function MinistryNameDialog({
  open,
  onClose,
  title,
  description,
  submitLabel,
  notice,
  otherAction,
  initialName,
  onSave,
}: MinistryNameDialogProps) {
  const formId = useId();
  const [pending, setPending] = useState(false);
  return (
    <ResponsiveFormSurface
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={title}
      description={description}
      closeDisabled={pending}
      footer={
        <>
          {otherAction ? (
            <Button
              type="button"
              variant="link"
              className="md:mr-auto md:px-0"
              disabled={pending}
              onClick={otherAction.onClick}
            >
              {otherAction.label}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            {m.ministries_cancel()}
          </Button>
          <Button type="submit" form={formId} disabled={pending}>
            {pending ? <Spinner /> : null}
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {notice}
        <MinistryNameForm
          id={formId}
          initialName={initialName}
          autoFocus
          onSave={async (input) => {
            setPending(true);
            try {
              await onSave(input);
            } finally {
              setPending(false);
            }
          }}
        />
      </div>
    </ResponsiveFormSurface>
  );
}
