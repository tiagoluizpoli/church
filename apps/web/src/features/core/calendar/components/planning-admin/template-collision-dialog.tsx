import '@/components/dialog-list-fade.css';
import { m } from '@church/i18n/messages';
import { PrecedenceAnswerRadios } from './precedence-answer-radios';
import type { TemplateCollisionDialogProps } from './template-collision-dialog.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';

export type {
  TemplateCollisionAnswerInput,
  TemplateCollisionDialogProps,
} from './template-collision-dialog.types';

/** Asks once per unanswered colliding pair, then resubmits the save with the answers. */
export function TemplateCollisionDialog({
  collisions,
  answers,
  pending,
  onAnswer,
  onConfirm,
  onCancel,
}: TemplateCollisionDialogProps) {
  const complete = collisions.every(({ templateId }) => answers[templateId]);

  return (
    <ResponsiveFormSurface
      open={collisions.length > 0}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
      title={m.event_templates_collision_title()}
      description={m.event_templates_collision_description()}
      medium
      closeDisabled={pending}
      data-testid="template-collision-dialog"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onCancel}
          >
            {m.event_templates_cancel()}
          </Button>
          <Button
            type="button"
            disabled={pending || !complete}
            data-testid="confirm-template-collision-button"
            onClick={onConfirm}
          >
            {m.event_templates_collision_confirm()}
          </Button>
        </>
      }
    >
      <div className="dialog-list-fade space-y-4 md:-mx-4 md:-my-2 md:max-h-96 md:overflow-y-auto md:px-4 md:py-2">
        {collisions.map(({ templateId, name }) => (
          <fieldset
            key={templateId}
            className="space-y-1"
            data-testid="template-collision-pair"
          >
            <legend className="font-semibold text-sm">{name}</legend>
            <PrecedenceAnswerRadios
              idPrefix={`collision-${templateId}`}
              name={name}
              value={answers[templateId] ?? null}
              disabled={pending}
              onChange={(answer) =>
                onAnswer({ otherTemplateId: templateId, answer })
              }
            />
          </fieldset>
        ))}
      </div>
    </ResponsiveFormSurface>
  );
}
