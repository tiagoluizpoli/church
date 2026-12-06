import { m } from '@church/i18n/messages';
import { ArrowLeft, ArrowLeftRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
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
  useEffect(() => {
    const rail = ref.current?.closest('aside');
    // Focus the best candidate: the rail's first Escolher, in ranking order.
    rail?.querySelector<HTMLElement>('[data-assign-fit]')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStep('request');
    };
    rail?.addEventListener('keydown', onKeyDown);
    return () => rail?.removeEventListener('keydown', onKeyDown);
  }, [setStep]);
  return (
    <div ref={ref} className="space-y-2" data-testid="swap-request-rail">
      <h2 className="flex items-start gap-2 font-semibold text-base">
        <ArrowLeftRight className="mt-1 size-4 shrink-0 text-primary" />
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
