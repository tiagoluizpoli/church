import { m } from '@church/i18n/messages';
import { ArrowLeft, ArrowLeftRight } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import type { SwapRequestProps } from './swap-request-balloon.types';
import { useSwapRequestBoard } from './swap-request-context';
import { firstName } from './swap-request-flow';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';

/** While covering, the rail leads with the spot being covered; Esc or "Voltar ao pedido" go back. */
export function SwapRequestRailHeading({ request }: SwapRequestProps) {
  const { setStep } = useSwapRequestBoard();
  const { churchTimezone: timeZone } = useTimezone();
  const isTouch = useFormControlSize() === 'touch';
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const heading = ref.current;
    const rail = heading?.closest('aside');
    if (!heading || !rail) return;
    // Only as far as needed: beside the board nothing moves; stacked below it, the heading comes up
    // and focusing the best candidate below it brings that up too.
    heading.scrollIntoView({ block: 'nearest' });
    // The rail landmark is named by the question while it asks it.
    rail.setAttribute('aria-labelledby', titleId);
    // Focus the best candidate: the rail's first Escolher, in ranking order.
    const focusBest = () => {
      const best = rail.querySelector<HTMLElement>('[data-assign-fit]');
      best?.focus();
      return Boolean(best);
    };
    // In the phone sheet the list's rows mount a render after this heading.
    const waiting = focusBest()
      ? undefined
      : new MutationObserver(() => {
          if (focusBest()) waiting?.disconnect();
        });
    waiting?.observe(rail, { childList: true, subtree: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStep('request');
    };
    rail.addEventListener('keydown', onKeyDown);
    return () => {
      waiting?.disconnect();
      rail.removeEventListener('keydown', onKeyDown);
      rail.removeAttribute('aria-labelledby');
    };
  }, [setStep, titleId]);
  return (
    <div
      ref={ref}
      className="swap-request-cover-heading space-y-2"
      data-testid="swap-request-rail"
    >
      <h2
        id={titleId}
        className="flex items-start gap-2 font-semibold text-base"
      >
        <ArrowLeftRight
          className="mt-1 size-4 shrink-0 text-primary"
          aria-hidden
        />
        {m.swap_board_rail_title({ name: firstName(request.volunteerName) })}
      </h2>
      <div className="space-y-2">
        <div
          className={
            isTouch
              ? 'text-muted-foreground text-sm'
              : 'text-muted-foreground text-xs'
          }
        >
          <p>
            {m.swap_board_spot({
              sector: request.sectorName,
              role: request.roleName,
              event: request.eventTitle,
            })}
          </p>
          <p>
            {formatInstantRangeOf({
              start: request.startsAt,
              end: request.endsAt,
              timeZone,
            })}
          </p>
        </div>
        <Button
          type="button"
          size={isTouch ? 'touch' : 'sm'}
          variant="outline"
          onClick={() => setStep('request')}
        >
          <ArrowLeft />
          {m.swap_board_rail_back()}
        </Button>
      </div>
    </div>
  );
}
