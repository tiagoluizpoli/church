import { m } from '@church/i18n/messages';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { SWAP_BALLOON_QUERY } from './swap-request-balloon';
import type {
  SwapRequestOutcome,
  SwapRequestOutcomeAnchorProps,
  SwapRequestOutcomeProps,
} from './swap-request-balloon.types';
import { useSwapRequestBoard } from './swap-request-context';
import { Facts, firstName } from './swap-request-flow';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
} from '@/components/ui/popover';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantOf } from '@/shared/utils/church-time';

function outcomeLine({ status, coveredBy }: SwapRequestOutcome): string {
  // Absent: left open. Null: covered by a Person who deleted their account.
  if (status === 'covered')
    return coveredBy !== undefined
      ? m.swap_board_outcome_covered({
          name: coveredBy ?? m.person_deleted_account(),
        })
      : m.swap_board_outcome_left_open();
  if (status === 'kept') return m.swap_board_outcome_kept();
  if (status === 'withdrawn') return m.swap_board_outcome_withdrawn();
  return m.swap_board_outcome_expired();
}

/** What happened to a request that is no longer open; no actions. */
function OutcomeBody({ outcome }: SwapRequestOutcomeProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const { resolvedBy, resolvedAt, reply, placedMessage, coveredBy } = outcome;
  return (
    <div className="space-y-4" data-testid="swap-request-outcome">
      <Facts request={outcome} />
      <div>
        <p className="font-semibold">{outcomeLine(outcome)}</p>
        {resolvedBy !== undefined && resolvedAt ? (
          <p className="text-muted-foreground">
            {m.swap_board_outcome_by({
              name: resolvedBy ?? m.person_deleted_account(),
              when: formatInstantOf({ value: resolvedAt, timeZone }),
            })}
          </p>
        ) : null}
      </div>
      {outcome.note ? (
        <blockquote className="radius-surface bg-muted px-3 py-2">
          {m.swap_board_reason({ reason: outcome.note })}
        </blockquote>
      ) : null}
      {reply ? (
        <p>
          {m.swap_board_outcome_message({
            name: firstName(outcome.volunteerName),
            message: reply,
          })}
        </p>
      ) : null}
      {placedMessage && coveredBy !== undefined ? (
        <p>
          {m.swap_board_outcome_message({
            name: firstName(coveredBy),
            message: placedMessage,
          })}
        </p>
      ) : null}
    </div>
  );
}

/** Inside the spot's cell: the outcome's balloon, anchored on the spot. */
export function SwapRequestOutcomeAnchor({
  shiftRequirementId,
}: SwapRequestOutcomeAnchorProps) {
  const { outcome, outcomeAnchor, onCloseSwapRequest, onAnchor } =
    useSwapRequestBoard();
  const isDesktop = useMediaQuery(SWAP_BALLOON_QUERY);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const anchors = Boolean(outcome) && outcomeAnchor === shiftRequirementId;
  // A filter can hide the cell: the board then shows the outcome in the sheet.
  useEffect(
    () => (anchors ? onAnchor(shiftRequirementId) : undefined),
    [anchors, shiftRequirementId, onAnchor],
  );
  if (!outcome || !isDesktop || outcomeAnchor !== shiftRequirementId)
    return null;
  return (
    <>
      <span ref={anchorRef} className="block h-0" aria-hidden />
      <Popover
        open
        modal="trap-focus"
        onOpenChange={(open) => !open && onCloseSwapRequest()}
      >
        <PopoverContent
          anchor={anchorRef}
          side="bottom"
          align="start"
          className="w-80 gap-3 p-4 text-sm"
          data-testid="swap-request-outcome-balloon"
        >
          <div className="flex items-start justify-between gap-2">
            <PopoverTitle className="font-semibold text-base">
              {m.swap_board_title()}
            </PopoverTitle>
            <PopoverClose
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={m.swap_board_close()}
                />
              }
            >
              <X />
            </PopoverClose>
          </div>
          <OutcomeBody outcome={outcome} />
        </PopoverContent>
      </Popover>
    </>
  );
}

/** Below the breakpoint, or when the spot is not on the board: the house dialog or sheet. */
export function SwapRequestOutcomeSheet() {
  const { outcome, outcomeOnBoard, onCloseSwapRequest } = useSwapRequestBoard();
  const isDesktop = useMediaQuery(SWAP_BALLOON_QUERY);
  if (!outcome || (isDesktop && outcomeOnBoard)) return null;
  return (
    <ResponsiveFormSurface
      open
      onOpenChange={(open) => !open && onCloseSwapRequest()}
      title={m.swap_board_title()}
      data-testid="swap-request-outcome-sheet"
    >
      <OutcomeBody outcome={outcome} />
    </ResponsiveFormSurface>
  );
}
