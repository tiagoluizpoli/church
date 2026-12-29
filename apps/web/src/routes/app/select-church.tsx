import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatRecency, parseInstant } from '@lunalabs/time';
import { useQuery } from '@tanstack/react-query';
import {
  createFileRoute,
  Link,
  Navigate,
  useNavigate,
} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  LogOut,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { ChurchLogoTile } from '@/components/church-logo-tile';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import type { ListActiveChurchOptions200ChurchesItem } from '@/infrastructure/api/churchAPI.schemas';
import { cn } from '@/lib/utils';
import { ChurchBanner } from '@/shared/components/church-banner';
import { ChurchOpeningScreen } from '@/shared/components/church-opening-screen';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useChooseChurch } from '@/shared/hooks/use-choose-church';
import { DocumentTitle } from '@/shared/hooks/use-document-title';
import { useSignOut } from '@/shared/hooks/use-sign-out';
import { releaseBootOpening } from '@/shared/utils/church-opening';
import { removedFromSearchSchema } from '@/shared/utils/membership-removal';
import { validateInternalReturnTarget } from '@/shared/utils/return-target';
import { activeChurchApi } from '@/utils/api-instances';

export const Route = createFileRoute('/app/select-church')({
  validateSearch: (search) =>
    removedFromSearchSchema
      .extend({ redirect: z.string().optional() })
      .parse(search),
  component: SelectChurchRoute,
});

interface ChurchCardProps {
  church: ListActiveChurchOptions200ChurchesItem;
  /** Its place in the list, for the staggered entrance. */
  index: number;
  isCurrent: boolean;
  isOpening: boolean;
  disabled: boolean;
  onOpen: (card: HTMLElement) => void;
}

function ChurchCard({
  church,
  index,
  isCurrent,
  isOpening,
  disabled,
  onOpen,
}: ChurchCardProps) {
  const role = church.isOwner
    ? m.access_role_owner()
    : church.accessLevel === 'admin'
      ? m.select_church_access_admin()
      : m.select_church_access_member();
  const lastOpened = church.lastOpenedAt
    ? m.select_church_last_visit({
        when: formatRecency({
          instant: parseInstant({ value: church.lastOpenedAt }),
          timeZone: church.timezone,
          locale: getLocale(),
        }),
      })
    : m.select_church_never_opened();

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(event) => onOpen(event.currentTarget)}
      data-testid={`select-church-option-${church.churchId}`}
      aria-current={isCurrent ? 'true' : undefined}
      style={{ animationDelay: `${index * 70}ms` }}
      className={cn(
        'group radius-surface fade-in-0 slide-in-from-bottom-3 relative flex h-full w-full animate-in flex-col overflow-hidden border border-border bg-card fill-mode-both text-left transition-[border-color,box-shadow] duration-500 ease-out hover:border-primary/35 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none motion-reduce:animate-none',
        disabled && !isOpening ? 'opacity-60' : null,
      )}
    >
      <ChurchBanner church={church} />
      {isCurrent ? (
        <Badge
          variant="secondary"
          className="absolute top-3 left-3 gap-1 bg-card/90 backdrop-blur-sm"
        >
          <Check aria-hidden="true" />
          {m.select_church_current()}
        </Badge>
      ) : (
        <span
          aria-hidden="true"
          className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full bg-card/85 text-muted-foreground backdrop-blur-sm transition-[color,translate] duration-200 group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none"
        >
          <ArrowRight className="size-4" />
        </span>
      )}
      {/* The logo sits on the banner's edge, framed by the card. */}
      <span className="relative -mt-9 ml-5 inline-flex w-fit rounded-[calc(var(--radius)+2px)] bg-card p-1 shadow-sm ring-1 ring-foreground/10">
        <ChurchLogoTile
          name={church.name}
          logoUrl={church.logoUrl ?? null}
          size="lobby"
          decorative
        />
      </span>
      <span className="block space-y-1 px-5 pt-3 pb-5">
        <span className="block text-balance font-semibold text-lg leading-snug">
          {church.name}
        </span>
        {church.locality ? (
          <span className="block text-muted-foreground text-sm">
            {church.locality}
          </span>
        ) : null}
        <span className="block text-muted-foreground text-sm">
          {isCurrent ? role : `${role} · ${lastOpened}`}
        </span>
      </span>
    </button>
  );
}

// The church lobby: outside the shell, because choosing a Church starts the
// app fresh. Reached after sign-in and from the sidebar's church menu.
function SelectChurchRoute() {
  const { session } = Route.useRouteContext();
  const { redirect, removedFrom } = Route.useSearch();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const returnTo = validateInternalReturnTarget({ target: redirect }) ?? '/app';

  const optionsQuery = useQuery({
    queryKey: ['active-church', 'options'],
    queryFn: () => activeChurchApi.listActiveChurchOptions(),
  });
  const chooseChurch = useChooseChurch({ destination: returnTo });
  // The cards unmount behind the opening screen; a failed switch puts focus
  // back on the one that was chosen.
  const [chosenId, setChosenId] = useState<string | null>(null);
  const hasFailed = chooseChurch.isError && !chooseChurch.opening;
  useEffect(() => {
    if (!hasFailed || !chosenId) return;
    document
      .querySelector<HTMLElement>(
        `[data-testid="select-church-option-${chosenId}"]`,
      )
      ?.focus();
  }, [hasFailed, chosenId]);
  // Arriving here from a switch that fell back to the lobby: lift its cover.
  useEffect(() => {
    releaseBootOpening();
  }, []);

  const churches = optionsQuery.data?.churches ?? [];
  const currentChurchId = session.data?.session.activeOrganizationId ?? null;
  const currentChurch = churches.find(
    (church) => church.churchId === currentChurchId,
  );
  const userName = session.data?.user.name;
  const intro = currentChurch
    ? m.select_church_intro_switching({ churchName: currentChurch.name })
    : churches.length === 1
      ? m.select_church_intro_single()
      : userName
        ? m.select_church_intro_named({ name: userName })
        : m.select_church_intro();

  // With no Church there is nothing to choose: say so, as the Active Church guard does.
  if (optionsQuery.isSuccess && churches.length === 0) {
    return <Navigate to="/app/no-access" search={{ removedFrom }} replace />;
  }

  if (chooseChurch.opening) {
    return (
      <ChurchOpeningScreen
        church={chooseChurch.opening}
        stalled={chooseChurch.stalled}
        onGiveUp={chooseChurch.giveUp}
      />
    );
  }

  return (
    <div className="min-h-screen">
      <header className="flex h-(--app-topbar-h) w-full items-center justify-between gap-4 px-(--workspace-pad-x)">
        {currentChurch ? (
          <Link
            to={returnTo}
            className={cn(
              buttonVariants({ variant: 'ghost' }),
              '-ml-2.5 min-h-11 text-sm md:min-h-0',
            )}
          >
            <ArrowLeft />
            {m.select_church_back_to({ churchName: currentChurch.name })}
          </Link>
        ) : (
          <>
            <span />
            {/* Only on the way in: from the app, signing out is in the account menu. */}
            <Button
              type="button"
              variant="ghost"
              className="-mr-2.5 min-h-11 text-sm md:min-h-0"
              onClick={() => signOut()}
            >
              <LogOut />
              {m.user_menu_sign_out()}
            </Button>
          </>
        )}
      </header>

      <main className="w-full px-(--workspace-pad-x) pt-6 pb-16 md:pt-10">
        <DocumentTitle name={m.select_church_title()} />
        <h1 className="max-w-3xl text-balance font-semibold text-3xl tracking-[-0.02em] md:text-4xl">
          {m.select_church_title()}
        </h1>
        <p className="mt-3 max-w-[60ch] text-pretty text-base text-muted-foreground">
          {intro}
        </p>

        {removedFrom ? (
          <div className="radius-surface mt-6 flex items-start gap-3 bg-amber-500/8 p-4">
            <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-500" />
            <p className="text-sm">
              {m.no_access_removed_from({ churchName: removedFrom })}
            </p>
          </div>
        ) : null}

        {chooseChurch.isError ? (
          <div
            role="alert"
            className="radius-surface mt-6 flex items-start gap-3 bg-destructive/8 p-4"
          >
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
            <p className="text-sm">{m.select_church_switch_error()}</p>
          </div>
        ) : null}

        <div className="mt-8 md:mt-10">
          {optionsQuery.isLoading ? (
            <Pending
              label={m.select_church_loading()}
              className="grid gap-5 sm:grid-cols-[repeat(auto-fill,minmax(17rem,22rem))]"
            >
              <Skeleton className="radius-surface h-44" />
              <Skeleton className="radius-surface h-44" />
            </Pending>
          ) : optionsQuery.isError ? (
            <RetryAlert
              message={m.select_church_load_error()}
              testId="select-church-load-error"
              onRetry={() => optionsQuery.refetch()}
            />
          ) : (
            <ul
              aria-label={m.select_church_list_label()}
              className="grid gap-5 sm:grid-cols-[repeat(auto-fill,minmax(17rem,22rem))]"
            >
              {churches.map((church, index) => (
                <li key={church.churchId}>
                  <ChurchCard
                    church={church}
                    index={index}
                    isCurrent={church.churchId === currentChurchId}
                    isOpening={chooseChurch.isPending}
                    disabled={chooseChurch.isPending}
                    onOpen={(card) => {
                      if (church.churchId === currentChurchId) {
                        navigate({ to: returnTo });
                        return;
                      }
                      setChosenId(church.churchId);
                      chooseChurch.choose({ church, source: card });
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
}
