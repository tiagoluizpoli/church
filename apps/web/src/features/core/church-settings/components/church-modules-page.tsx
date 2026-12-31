import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import {
  useAccessFollowsModules,
  useChurchModules,
} from '@/features/core/church-settings/church-modules-queries';
import { ModulesList } from '@/features/core/church-settings/components/church-modules-list';
import type { ChurchModulesPageProps } from '@/features/core/church-settings/components/church-modules-page.types';
import { ModulesStats } from '@/features/core/church-settings/components/church-modules-stats';
import {
  AnnouncedTermsLine,
  TermsAlert,
} from '@/features/core/church-settings/components/church-modules-terms';
import { ModuleRange } from '@/features/core/church-settings/components/module-range';
import { isKnown } from '@/features/core/church-settings/components/module-texts';
import { ModulesIncluded } from '@/features/core/church-settings/components/modules-included';
import { RetryAlert } from '@/shared/components/retry-alert';

/**
 * What the whole Church has on (spec #1549): the Owner and Admins only. A
 * switch asks before anything changes; the route gives the window Billing's part.
 */
export function ChurchModulesPage({
  seesBills,
  bills,
  asked,
  onAsked,
  payment,
  billingAlert,
  isAlertKnown,
  setupProgress,
  onModulesChanged,
}: ChurchModulesPageProps) {
  const modulesQuery = useChurchModules();
  const { data } = modulesQuery;
  useAccessFollowsModules(data?.modules);
  // Everything lands at once: one part after another would push the page down.
  const isLoading = !isAlertKnown || (!data && !modulesQuery.isError);
  const listTitleId = useId();
  const reasonId = useId();
  const modules = data?.modules.flatMap(({ module, ...state }) =>
    isKnown(module) ? [{ ...state, module }] : [],
  );
  // One with no price at any size has nothing to compare.
  const priced = modules?.filter(({ rangePrices }) =>
    rangePrices.some(({ priceReais }) => priceReais !== null),
  );

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={m.nav_modules()}
        description={m.church_modules_description()}
        autoFocusTitle
        aside={
          !isLoading && data && modules ? (
            <ModulesStats modules={modules} memberRange={data.memberRange} />
          ) : undefined
        }
      />
      {/* Mounted from the start, so it asks with the rest. */}
      <div className={isLoading ? 'hidden' : 'contents'}>{billingAlert}</div>
      {isLoading ? (
        <Pending
          label={m.church_modules_loading()}
          className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]"
        >
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-96 w-full" />
        </Pending>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section
            aria-labelledby={listTitleId}
            className="surface-panel @container flex flex-col overflow-hidden"
          >
            <div className="space-y-4 p-4 md:px-5">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
                <div className="space-y-1">
                  <h2 id={listTitleId} className="workspace-section-title">
                    {m.church_modules_list_title()}
                  </h2>
                  {seesBills ? null : (
                    <p className="text-pretty text-muted-foreground text-sm">
                      {m.church_modules_bills_with()}
                    </p>
                  )}
                </div>
                {seesBills ? (
                  <Link
                    to="/app/billing"
                    className="font-medium text-primary text-sm underline underline-offset-4 max-md:py-3"
                  >
                    {m.church_modules_see_bills()}
                  </Link>
                ) : null}
              </div>
              {data?.terms && !data.terms.isAccepted ? (
                <TermsAlert
                  terms={data.terms}
                  hasModuleOn={data.modules.some(({ isOn }) => isOn)}
                />
              ) : null}
              {data?.terms?.announced ? (
                <AnnouncedTermsLine announced={data.terms.announced} />
              ) : null}
              {data ? null : (
                <RetryAlert
                  testId="church-modules-error"
                  message={m.church_modules_load_failed()}
                  onRetry={() => modulesQuery.refetch()}
                />
              )}
            </div>
            {data && modules ? (
              <ModulesList
                modules={modules}
                memberRange={data.memberRange}
                reasonId={reasonId}
                openCycles={data.openCycles}
                terms={data.terms}
                turnOnBlocked={data.turnOnBlocked}
                seesBills={seesBills}
                bills={bills}
                asked={asked}
                onAsked={onAsked}
                payment={payment}
                setupProgress={setupProgress}
                onModulesChanged={onModulesChanged}
              />
            ) : null}
          </section>
          <div className="flex flex-col gap-4">
            <ModulesIncluded />
            {data && priced && priced.length > 0 ? (
              <ModuleRange
                modules={priced}
                on={modules?.filter(({ isOn }) => isOn) ?? []}
                memberRange={data.memberRange}
                memberCount={data.memberCount}
                reasonId={reasonId}
              />
            ) : null}
          </div>
        </div>
      )}
    </WorkspacePage>
  );
}
