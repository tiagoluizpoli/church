import { m } from '@church/i18n/messages';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import type { ListActiveChurchOptions200ChurchesItem } from '@/infrastructure/api/churchAPI.schemas';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

/** One lap of the trace; index.html's `church-opening-trace` animation matches it. */
const TRACE_LAP_MS = 2000;

/** The frame the trace runs round; index.html's boot repaint draws the same one. */
const TRACE_FRAME = {
  x: 1.5,
  y: 1.5,
  width: 117,
  height: 117,
  rx: 24,
  pathLength: 100,
} as const;

/** The logo's shared name: the clicked logo morphs into it (useChooseChurch). */
export const OPENING_LOGO_TRANSITION = 'church-opening-logo';

interface ChurchOpeningScreenProps {
  church: ListActiveChurchOptions200ChurchesItem;
  /** The switch is taking longer than it should: offer a way out. */
  stalled: boolean;
  onGiveUp: () => void;
}

/**
 * Covers the page while the app reloads into the chosen Church. Its classes
 * live in index.html, beside the boot script that paints the same screen on
 * the next page's first frame, so the two are identical and the reload is one
 * continuous moment.
 */
export function ChurchOpeningScreen({
  church,
  stalled,
  onGiveUp,
}: ChurchOpeningScreenProps) {
  const logoUrl = church.logoUrl ?? null;
  const accentColor = church.accentColor ?? null;
  const screenRef = useRef<HTMLDivElement>(null);
  // The lap position from the wall clock, so the boot repaint after the
  // reload (index.html) picks the trace up exactly where it was.
  const [tracePhase] = useState(
    () =>
      `-${Math.round((performance.timeOrigin + performance.now()) % TRACE_LAP_MS)}ms`,
  );

  // The app behind is leaving: keyboard and screen reader stay on this screen.
  useEffect(() => {
    const app = document.getElementById('app');
    app?.setAttribute('inert', '');
    screenRef.current?.focus();
    return () => app?.removeAttribute('inert');
  }, []);
  useEffect(() => {
    if (stalled) screenRef.current?.querySelector('button')?.focus();
  }, [stalled]);

  // Portalled: an ancestor with a backdrop blur (the mobile header) would
  // otherwise trap this fixed screen inside its own box.
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      data-testid="church-opening-screen"
      ref={screenRef}
      tabIndex={-1}
      className="church-opening outline-none"
      style={
        accentColor
          ? ({ '--church-tint': accentColor } as CSSProperties)
          : undefined
      }
    >
      <div
        className="church-opening-mark"
        style={{ '--trace-phase': tracePhase } as CSSProperties}
      >
        <svg
          className="church-opening-trace"
          viewBox="0 0 120 120"
          aria-hidden="true"
        >
          <rect className="track" {...TRACE_FRAME} />
          <rect className="run" {...TRACE_FRAME} />
        </svg>
        {logoUrl ? (
          <img
            className="church-opening-logo"
            src={logoUrl}
            alt=""
            style={{ viewTransitionName: OPENING_LOGO_TRANSITION }}
          />
        ) : (
          <span
            className="church-opening-logo"
            aria-hidden="true"
            style={{ viewTransitionName: OPENING_LOGO_TRANSITION }}
          >
            {formatVolunteerInitials({ volunteerName: church.name })}
          </span>
        )}
      </div>
      {/* Only the mark and this line are laid out, exactly as in the boot
          repaint (index.html): anything else here would shift them on reload.
          The stall message hangs below, out of the flow. */}
      <div className="relative">
        <p className="church-opening-message">
          {m.church_opening({ churchName: church.name })}
        </p>
        {stalled ? (
          <div className="absolute top-full left-1/2 mt-6 flex w-[min(36ch,calc(100vw-3rem))] -translate-x-1/2 flex-col items-center gap-3">
            <p className="max-w-[36ch] text-pretty text-muted-foreground text-sm">
              {m.church_opening_slow()}
            </p>
            <Button
              type="button"
              variant="outline"
              size="touch"
              onClick={onGiveUp}
            >
              {m.church_opening_give_up()}
            </Button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
