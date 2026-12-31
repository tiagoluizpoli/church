import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { Settings2 } from 'lucide-react';
import { useEffect } from 'react';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { SetupChecklist } from '@/features/core/home/components/setup-checklist';
import { HomeError } from '@/shared/components/home-error';
import type {
  HomeReadProps,
  HomeSectionProps,
} from '@/shared/components/home-section-props.types';
import { HomeWidget } from '@/shared/components/home-widget';
import { homeSectionQueryKey } from '@/shared/utils/home-query-keys';
import { setupApi } from '@/utils/api-instances';

/**
 * Home's Church section for a ChurchAdmin: the setup checklist until the
 * Church has ever opened a Cycle, then the next-Cycle card for good.
 */
export function useSetupProgress({
  churchId,
  userId,
  enabled = true,
}: HomeReadProps) {
  return useQuery({
    queryKey: homeSectionQueryKey({
      section: 'church',
      churchId,
      userId,
      parts: ['setup-progress'],
    }),
    queryFn: () => setupApi.getSetupProgress(),
    // Setup happens in other tabs; returning to Home shows it.
    refetchOnWindowFocus: 'always',
    enabled,
  });
}

const SETUP_ID = 'home-setup';
const PERSON_MOVES = ['wheel', 'touchmove', 'pointerdown', 'keydown'];

/** Lands on the steps for `/app#home-setup`, and stays on them while Home loads above, until the person moves. */
function useLandOnSteps() {
  useEffect(() => {
    const steps = document.getElementById(SETUP_ID);
    const title = steps?.querySelector('h3');
    if (window.location.hash !== `#${SETUP_ID}` || !steps || !title) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const follow = new ResizeObserver(() => steps.scrollIntoView());
    const stop = () => follow.disconnect();
    // On a desktop `main` scrolls and the body never grows: watch what is inside it.
    follow.observe(steps.closest('main > *') ?? document.body);
    for (const move of PERSON_MOVES) {
      window.addEventListener(move, stop, { once: true, passive: true });
    }
    return () => {
      stop();
      for (const move of PERSON_MOVES) window.removeEventListener(move, stop);
    };
  }, []);
}

export function ChurchSection(props: HomeSectionProps) {
  useLandOnSteps();
  const progressQuery = useSetupProgress(props);
  const { data: progress } = progressQuery;
  if (progress?.hasEverOpenedCycle) return null;

  return (
    <HomeWidget
      id={SETUP_ID}
      className="scroll-mt-24"
      title={m.home_setup_section()}
      icon={<Settings2 aria-hidden className="size-4" />}
      tone="notice"
    >
      {progressQuery.isError ? (
        <HomeError
          message={m.home_setup_load_error()}
          onRetry={() => progressQuery.refetch()}
        />
      ) : !progress ? (
        <Pending label={m.home_setup_loading()}>
          <Skeleton className="h-24 w-full" />
        </Pending>
      ) : (
        <SetupChecklist progress={progress} />
      )}
    </HomeWidget>
  );
}
