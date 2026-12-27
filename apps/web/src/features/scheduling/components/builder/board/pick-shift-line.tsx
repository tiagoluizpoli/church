import { m } from '@church/i18n/messages';
import { useEffect, useEffectEvent, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { PickShiftLineProps } from './pick-shift-line.types';
import { Button } from '@/components/ui/button';

/**
 * Where the board sits out of sight of the volunteer list: picking a person
 * takes the leader, and the focus, to the first Shift that offers them, with
 * this line over the page to say what to do and to go back.
 */
export function PickShiftLine({ volunteerName, onCancel }: PickShiftLineProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const cancel = useEffectEvent(onCancel);
  useEffect(() => {
    // A Shift they are ready for first, else any that offers them.
    const target =
      document.querySelector<HTMLElement>(
        '[data-selected-fit="ready"] [data-pick-assign]',
      ) ??
      document.querySelector<HTMLElement>('[data-pick-assign]') ??
      cancelRef.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({
      behavior: still ? 'auto' : 'smooth',
      block: 'center',
      inline: 'center',
    });
  }, []);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // An open picker or dialog owns its own Escape.
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
        return;
      }
      cancel();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  return createPortal(
    <div
      className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg border bg-card p-3 shadow-lg"
      data-testid="pick-shift-line"
    >
      <p role="status" className="min-w-0 text-sm">
        {m.builder_ui_pick_shift_for({ name: volunteerName })}
      </p>
      <Button
        ref={cancelRef}
        type="button"
        variant="outline"
        size="touch"
        className="md:pointer-fine:h-8"
        onClick={onCancel}
      >
        {m.builder_ui_cancel()}
      </Button>
    </div>,
    document.body,
  );
}
