import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { Check } from 'lucide-react';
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
import {
  AnnouncedTermsLine,
  TermsAlert,
} from '@/features/core/church-settings/components/church-modules-terms';
import { ModulePrices } from '@/features/core/church-settings/components/module-prices';
import { isKnown } from '@/features/core/church-settings/components/module-texts';
import { rangeText } from '@/shared/billing/member-range-text';
import { RetryAlert } from '@/shared/components/retry-alert';

const INCLUDED = [
  m.church_modules_included_people,
  m.church_modules_included_ministries,
  m.church_modules_included_events,
  m.church_modules_included_identity,
  m.church_modules_included_notifications,
];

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
  setupProgress,
  onModulesChanged,
}: ChurchModulesPageProps) {
  const modulesQuery = useChurchModules();
  const { data } = modulesQuery;
  useAccessFollowsModules(data?.modules);
  const listTitleId = useId();
  const reasonId = useId();
  const includedTitleId = useId();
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
      />
      {billingAlert}
      <section
        aria-labelledby={listTitleId}
        className="surface-panel overflow-hidden"
      >
        <div className="workspace-panel-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <div className="space-y-1">
              <h2 id={listTitleId} className="workspace-section-title">
                {m.church_modules_list_title()}
              </h2>
              {data && priced && priced.length > 0 ? (
                <p id={reasonId} className="text-muted-foreground text-sm">
                  {m.church_modules_prices_reason({
                    range: rangeText(data.memberRange),
                  })}
                </p>
              ) : null}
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
          {data ? null : modulesQuery.isError ? (
            <RetryAlert
              testId="church-modules-error"
              message={m.church_modules_load_failed()}
              onRetry={() => modulesQuery.refetch()}
            />
          ) : (
            <Pending label={m.church_modules_loading()}>
              <Skeleton className="h-28 w-full" />
            </Pending>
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
      {data && priced && priced.length > 0 ? (
        <ModulePrices
          modules={priced}
          on={modules?.filter(({ isOn }) => isOn) ?? []}
          memberRange={data.memberRange}
          memberCount={data.memberCount}
        />
      ) : null}
      <section
        aria-labelledby={includedTitleId}
        className="surface-panel workspace-panel-lg space-y-4"
      >
        <div className="workspace-section-header">
          <h2 id={includedTitleId} className="workspace-section-title">
            {m.church_modules_included_title()}
          </h2>
          <p className="workspace-section-description">
            {m.church_modules_included_description()}
          </p>
        </div>
        <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {INCLUDED.map((label) => (
            <li key={label()} className="flex items-start gap-2">
              <Check
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              />
              {label()}
            </li>
          ))}
        </ul>
      </section>
    </WorkspacePage>
  );
}
