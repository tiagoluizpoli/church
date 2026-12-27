import { m } from '@church/i18n/messages';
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
import { isKnown } from '@/features/core/church-settings/components/module-texts';
import { RetryAlert } from '@/shared/components/retry-alert';

const INCLUDED = [
  m.church_modules_included_people,
  m.church_modules_included_ministries,
  m.church_modules_included_events,
  m.church_modules_included_identity,
  m.church_modules_included_notifications,
];

/**
 * What the whole Church has on (spec #1549): the Owner and Admins only. The
 * route places the next Bill beside the list, for who may see the Church's
 * bills, and the Range chips in the header.
 */
export function ChurchModulesPage({
  onChanges,
  proRated,
  billPanel,
  billingAlert,
  renderRange,
  setupProgress,
  onModulesChanged,
}: ChurchModulesPageProps) {
  const modulesQuery = useChurchModules();
  const { data } = modulesQuery;
  useAccessFollowsModules(data?.modules);
  const listTitleId = useId();
  const includedTitleId = useId();
  const ownerNeededId = useId();
  const modules = data?.modules.flatMap(({ module, ...state }) =>
    isKnown(module) ? [{ ...state, module }] : [],
  );

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={m.nav_modules()}
        description={m.church_modules_description()}
        autoFocusTitle
        aside={data ? renderRange(data) : null}
      />
      {billingAlert}
      {/* Placed by grid: on a phone list, Bill, included; from lg the Bill is a stack of its own,
          and where all three fit without squeezing, included is the third column. */}
      <div className="@container">
        <div
          className={
            billPanel
              ? 'grid @min-[92rem]:grid-cols-[minmax(0,48rem)_minmax(18rem,24rem)_minmax(18rem,24rem)] items-start gap-4 lg:grid-cols-[minmax(0,48rem)_minmax(18rem,24rem)] lg:grid-rows-[auto_1fr]'
              : 'grid gap-4'
          }
        >
          <section
            aria-labelledby={listTitleId}
            className="surface-panel max-w-3xl space-y-4 p-4"
          >
            <h2 id={listTitleId} className="font-semibold text-lg">
              {m.church_modules_list_title()}
            </h2>
            {data?.terms && !data.terms.isAccepted ? (
              <TermsAlert
                terms={data.terms}
                hasModuleOn={data.modules.some(({ isOn }) => isOn)}
                ownerNeededId={ownerNeededId}
              />
            ) : null}
            {data?.terms?.announced ? (
              <AnnouncedTermsLine announced={data.terms.announced} />
            ) : null}
            {data && modules ? (
              <ModulesList
                modules={modules}
                openCycles={data.openCycles}
                terms={data.terms}
                turnOnBlocked={data.turnOnBlocked}
                seesBills={billPanel !== null}
                ownerNeededId={ownerNeededId}
                onChanges={onChanges}
                proRated={proRated}
                setupProgress={setupProgress}
                onModulesChanged={onModulesChanged}
              />
            ) : modulesQuery.isError ? (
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
          </section>
          {billPanel ? (
            <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
              {billPanel}
            </div>
          ) : null}
          <section
            aria-labelledby={includedTitleId}
            className={
              billPanel
                ? 'surface-panel @min-[92rem]:col-start-3 @min-[92rem]:row-start-1 max-w-3xl space-y-3 p-4'
                : 'surface-panel max-w-3xl space-y-3 p-4'
            }
          >
            <div className="space-y-1">
              <h2 id={includedTitleId} className="font-semibold text-lg">
                {m.church_modules_included_title()}
              </h2>
              <p className="text-muted-foreground text-sm">
                {m.church_modules_included_description()}
              </p>
            </div>
            <ul
              className={
                billPanel
                  ? 'grid @min-[92rem]:grid-cols-1 gap-2 text-sm sm:grid-cols-2'
                  : 'grid gap-2 text-sm sm:grid-cols-2'
              }
            >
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
        </div>
      </div>
    </WorkspacePage>
  );
}
