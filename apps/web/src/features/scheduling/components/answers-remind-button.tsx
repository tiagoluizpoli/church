import { m } from '@church/i18n/messages';
import { BellIcon } from 'lucide-react';
import { useId } from 'react';
import type { AnswersRemindButtonProps } from './answers-remind-button.types';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Lembrar: cooling down it reads as unavailable, yet stays focusable to announce why. */
export function AnswersRemindButton({
  remind,
  count,
  size,
  short = false,
}: AnswersRemindButtonProps) {
  const cooldownId = useId();
  const nobodyId = useId();
  const cooldownText = m.answers_remind_cooldown({ time: remind.cooldownTime });
  // A running cooldown keeps its own label and reason; the count follows it.
  const nobody = count === 0 && !remind.coolingDown;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        data-testid="answers-remind"
        // Same size and slot as Lembrar, the full sentence in its description.
        // 75%: its time is information, kept AA-legible. At zero, plain off (50%).
        className={cn(
          'aria-disabled:cursor-not-allowed',
          nobody ? 'aria-disabled:opacity-50' : 'aria-disabled:opacity-75',
        )}
        disabled={remind.pending}
        aria-disabled={nobody || remind.coolingDown || undefined}
        aria-describedby={
          nobody ? nobodyId : remind.coolingDown ? cooldownId : undefined
        }
        title={remind.coolingDown ? cooldownText : undefined}
        onClick={() => {
          if (!nobody) remind.remind();
        }}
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
      {nobody ? (
        <span id={nobodyId} className="text-muted-foreground text-xs">
          {m.answers_remind_nobody()}
        </span>
      ) : null}
      {remind.coolingDown ? (
        <span id={cooldownId} className="sr-only">
          {cooldownText}
        </span>
      ) : null}
    </>
  );
}
