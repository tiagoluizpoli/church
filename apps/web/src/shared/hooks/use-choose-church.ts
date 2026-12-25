import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ListActiveChurchOptions200ChurchesItem } from '@/infrastructure/api/churchAPI.schemas';
import { OPENING_LOGO_TRANSITION } from '@/shared/components/church-opening-screen';
import type {
  ChooseChurchInput,
  ChooseChurchVariables,
  UseChooseChurchInput,
} from '@/shared/hooks/use-choose-church.types';
import { switchActiveChurch } from '@/shared/utils/active-church-switch';
import { rememberGiveUp, rememberOpening } from '@/shared/utils/church-opening';
import { reloadInto } from '@/shared/utils/reload-into';
import { selectActiveChurch } from '@/shared/utils/select-active-church';

/** Past this, the opening screen offers a way out instead of spinning on. */
const STALL_AFTER_MS = 8000;

/**
 * Makes the chosen Church the Active Church and reloads the app into the
 * destination. `choose` grows the clicked logo into the opening screen, which
 * stays up through the reload (the boot script repaints it) until the new
 * Church is on screen.
 */
export function useChooseChurch({
  destination,
  destinationInChurch,
}: UseChooseChurchInput) {
  const queryClient = useQueryClient();
  const [opening, setOpening] =
    useState<ListActiveChurchOptions200ChurchesItem>();
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    setStalled(false);
    if (!opening) return;
    const timer = window.setTimeout(() => setStalled(true), STALL_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [opening]);

  const mutation = useMutation({
    mutationFn: ({ church, morphed }: ChooseChurchVariables) =>
      switchActiveChurch({
        availableAreas: church.availableAreas,
        churchId: church.churchId,
        churchName: church.name,
        destination,
        destinationInChurch,
        navigate: async ({ destination: next }) => {
          // Leaving mid-morph would cut the one gesture short.
          await morphed;
          rememberOpening({
            church,
            message: m.church_opening({ churchName: church.name }),
          });
          reloadInto({ destination: next });
        },
        queryClient,
        selectActiveChurch: async ({ churchId }) => {
          await selectActiveChurch({ churchId });
        },
      }),
    // The screen goes up a frame after `mutate` (inside the View Transition):
    // a failure faster than that must wait for it, or it would come back up.
    onError: async (_error, { morphed }) => {
      await morphed;
      setOpening(undefined);
    },
  });

  const choose = ({ church, source }: ChooseChurchInput): void => {
    const show = () => flushSync(() => setOpening(church));
    const logo = source?.querySelector<HTMLElement>(
      '[data-testid="church-logo-tile"]',
    );
    const reducedMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    let morphed: Promise<void> = Promise.resolve();
    if (logo && document.startViewTransition && !reducedMotion) {
      logo.style.viewTransitionName = OPENING_LOGO_TRANSITION;
      // Sequences the page fade (index.css), so the two never show through each other.
      document.documentElement.dataset.churchSwitch = '';
      const transition = document.startViewTransition(() => {
        // One name per frame: the opening screen's logo takes it over.
        logo.style.viewTransitionName = '';
        show();
      });
      morphed = transition.finished
        .catch(() => undefined)
        .finally(() => {
          delete document.documentElement.dataset.churchSwitch;
        });
    } else {
      show();
    }
    mutation.mutate({ church, morphed });
  };

  return {
    choose,
    opening,
    stalled,
    isError: mutation.isError,
    isPending: mutation.isPending,
    giveUp: () => {
      rememberGiveUp();
      reloadInto({ destination: window.location.href });
    },
  };
}
