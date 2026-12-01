import { m } from '@church/i18n/messages';
import { BellIcon } from 'lucide-react';
import { useId } from 'react';
import type { AnswersRemindButtonProps } from './answers-remind-button.types';
import { Button } from '@/components/ui/button';

/** Lembrar: cooling down it reads as unavailable, yet stays focusable to announce why. */
export function AnswersRemindButton({
  remind,
  count,
  size,
  short = false,
}: AnswersRemindButtonProps) {
  const cooldownId = useId();
  const cooldownText = m.answers_remind_cooldown({ time: remind.cooldownTime });
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        data-testid="answers-remind"
        // Same size and slot as Lembrar, the full sentence in its description.
        // 75%: its time is information, kept AA-legible.
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-75"
        disabled={remind.pending}
        aria-disabled={remind.coolingDown || undefined}
        aria-describedby={remind.coolingDown ? cooldownId : undefined}
        title={remind.coolingDown ? cooldownText : undefined}
        onClick={remind.remind}
        // The short label still names the whole action.
        aria-label={
          short && !remind.pending && !remind.coolingDown
            ? m.answers_remind({ count })
            : undefined
        }
      >
        <BellIcon />
        {remind.pending
          ? m.answers_remind_pending()
          : remind.coolingDown
            ? m.answers_remind_at({ time: remind.cooldownTime })
            : short
              ? m.builder_answers_remind_short({ count })
              : m.answers_remind({ count })}
      </Button>
      {remind.coolingDown ? (
        <span id={cooldownId} className="sr-only">
          {cooldownText}
        </span>
      ) : null}
    </>
  );
}
