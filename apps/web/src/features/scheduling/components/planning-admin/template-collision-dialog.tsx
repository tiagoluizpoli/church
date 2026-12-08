import '@/components/dialog-list-fade.css';
import { m } from '@church/i18n/messages';
import { PrecedenceAnswerRadios } from './precedence-answer-radios';
import type { TemplateCollisionDialogProps } from './template-collision-dialog.types';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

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
    <AlertDialog
      open={collisions.length > 0}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
    >
      <AlertDialogContent
        data-testid="template-collision-dialog"
        className="data-[size=default]:sm:max-w-2xl"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {m.event_templates_collision_title()}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {m.event_templates_collision_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogBody className="dialog-list-fade space-y-4 md:max-h-96">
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
        </AlertDialogBody>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            {m.event_templates_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={pending || !complete}
            data-testid="confirm-template-collision-button"
            onClick={onConfirm}
          >
            {m.event_templates_collision_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
