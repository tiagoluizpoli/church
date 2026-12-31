import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ArrowRight, CircleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { z } from 'zod';
import { ChurchLogoTile } from '@/components/church-logo-tile';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import type { ListActiveChurchOptions200ChurchesItem } from '@/infrastructure/api/churchAPI.schemas';
import { ChurchOpeningScreen } from '@/shared/components/church-opening-screen';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useChooseChurch } from '@/shared/hooks/use-choose-church';
import { DocumentTitle } from '@/shared/hooks/use-document-title';
import { releaseBootOpening } from '@/shared/utils/church-opening';
import { leaveHomeNotice } from '@/shared/utils/home-notice';
import { validateInternalReturnTarget } from '@/shared/utils/return-target';
import { activeChurchApi } from '@/utils/api-instances';

const HOME_PATH = '/app';
/** Wraps the target Church's logo, which grows into the opening screen. */
const TARGET_LOGO_ID = 'switch-church-target-logo';

const switchChurchConfirmSearchSchema = z.object({
  target: z.string(),
  redirect: z.string().optional(),
});

export const Route = createFileRoute('/app/switch-church-confirm')({
  validateSearch: (search) => switchChurchConfirmSearchSchema.parse(search),
  component: SwitchChurchConfirmRoute,
});

interface CrossChurchConfirmCardProps {
  currentChurch: ListActiveChurchOptions200ChurchesItem;
  targetChurch: ListActiveChurchOptions200ChurchesItem;
  isSwitchError: boolean;
  isSwitchPending: boolean;
  onStay: () => void;
  onSwitch: () => void;
}

function CrossChurchConfirmCard({
  currentChurch,
  targetChurch,
  isSwitchError,
  isSwitchPending,
  onStay,
  onSwitch,
}: CrossChurchConfirmCardProps) {
  return (
    <div className="flex min-h-screen justify-center px-(--workspace-pad-x) py-10 md:items-center">
      <main className="w-full max-w-xl">
        {/* From the Church you are in to the one the link opens. */}
        <div className="flex items-center gap-4">
          <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
            <ChurchLogoTile
              name={currentChurch.name}
              logoUrl={currentChurch.logoUrl ?? null}
              size="lobby"
              decorative
            />
            <span className="text-balance text-muted-foreground text-sm">
              {currentChurch.name}
            </span>
          </div>
          <ArrowRight
            aria-hidden="true"
            className="size-5 shrink-0 text-muted-foreground"
          />
          <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
            <span id={TARGET_LOGO_ID} className="contents">
              <ChurchLogoTile
                name={targetChurch.name}
                logoUrl={targetChurch.logoUrl ?? null}
                size="lobby"
                decorative
              />
            </span>
            <span className="text-balance font-semibold text-sm">
              {targetChurch.name}
            </span>
          </div>
        </div>

        <DocumentTitle name={m.switch_church_title()} />
        <h1 className="mt-10 text-balance text-center font-semibold text-3xl tracking-[-0.02em] md:text-4xl">
          {m.switch_church_title()}
        </h1>
        <p className="mt-3 text-pretty text-center text-base text-muted-foreground">
          {m.switch_church_currently_in({
            currentChurchName: currentChurch.name,
            targetChurchName: targetChurch.name,
          })}
        </p>

        {isSwitchError ? (
          <div
            role="alert"
            className="radius-surface mt-6 flex items-start gap-3 bg-destructive/8 p-4"
          >
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
            <p className="text-sm">{m.switch_church_switch_error()}</p>
          </div>
        ) : null}

        <div className="mt-8 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Button
            variant="outline"
            className="min-h-11 text-sm sm:min-h-9"
            onClick={onStay}
            disabled={isSwitchPending}
          >
            {m.switch_church_stay({ churchName: currentChurch.name })}
          </Button>
          <Button
            className="min-h-11 text-sm sm:min-h-9"
            onClick={onSwitch}
            disabled={isSwitchPending}
          >
            {m.switch_church_switch({ churchName: targetChurch.name })}
            {isSwitchPending ? <Spinner /> : <ArrowRight />}
          </Button>
        </div>
      </main>
    </div>
  );
}

function SwitchChurchConfirmRoute() {
  const { session } = Route.useRouteContext();
  const { target, redirect } = Route.useSearch();
  const navigate = useNavigate();
  const destination =
    validateInternalReturnTarget({ target: redirect }) ?? HOME_PATH;
  const currentChurchId = session.data?.session.activeOrganizationId ?? null;

  const optionsQuery = useQuery({
    queryKey: ['active-church', 'options'],
    queryFn: () => activeChurchApi.listActiveChurchOptions(),
  });
  // The link named this Church: its record exists there, so open it (#1586).
  const switchMutation = useChooseChurch({
    destination,
    destinationInChurch: true,
  });
  // Arriving here from a switch: lift the cover its reload painted.
  useEffect(() => {
    releaseBootOpening();
  }, []);

  const churches = optionsQuery.data?.churches ?? [];
  const currentChurch = churches.find(
    (church) => church.churchId === currentChurchId,
  );
  const targetChurch = churches.find((church) => church.churchId === target);
  const hasMembershipChanged =
    optionsQuery.isSuccess && (!currentChurch || !targetChurch);
  // A link into the Church already active needs no question.
  const isAlreadyThere = optionsQuery.isSuccess && target === currentChurchId;

  // A Membership changed between the deep link firing and this page
  // loading. Keep the current Active Church and deny generically rather
  // than confirm a switch to a Church the caller can no longer prove.
  useEffect(() => {
    if (isAlreadyThere) {
      navigate({ to: destination });
    } else if (hasMembershipChanged) {
      leaveHomeNotice({ accessDenied: true });
      navigate({ to: HOME_PATH });
    }
  }, [isAlreadyThere, hasMembershipChanged, destination, navigate]);

  const handleStay = (): void => {
    navigate({ to: HOME_PATH });
  };

  const handleSwitch = (): void => {
    if (!targetChurch) return;
    switchMutation.choose({
      church: targetChurch,
      source: document.getElementById(TARGET_LOGO_ID),
    });
  };

  if (switchMutation.opening) {
    return (
      <ChurchOpeningScreen
        church={switchMutation.opening}
        stalled={switchMutation.stalled}
        onGiveUp={switchMutation.giveUp}
      />
    );
  }

  if (optionsQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center px-(--workspace-pad-x) py-10">
        <Pending
          label={m.switch_church_loading()}
          className="w-full max-w-md space-y-4"
        >
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-10 w-full" />
        </Pending>
      </div>
    );
  }

  if (optionsQuery.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center px-(--workspace-pad-x) py-10">
        <RetryAlert
          message={m.switch_church_load_error()}
          testId="switch-church-confirm-load-error"
          onRetry={() => optionsQuery.refetch()}
        />
      </div>
    );
  }

  if (
    isAlreadyThere ||
    hasMembershipChanged ||
    !currentChurch ||
    !targetChurch
  ) {
    return null;
  }

  return (
    <CrossChurchConfirmCard
      currentChurch={currentChurch}
      targetChurch={targetChurch}
      isSwitchError={switchMutation.isError}
      isSwitchPending={switchMutation.isPending}
      onStay={handleStay}
      onSwitch={handleSwitch}
    />
  );
}
