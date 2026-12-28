import { m } from '@church/i18n/messages';
import { Link, useMatches } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';
import {
  createContext,
  use,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { MobileDrawer } from '@/components/mobile-drawer';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import type {
  MinistrySettingsContextValue,
  MinistrySettingsHeadingProps,
  MinistrySettingsListProps,
  MinistrySettingsSurfaceProps,
} from '@/shared/components/ministry-sections.types';

const MinistrySettingsContext =
  createContext<MinistrySettingsContextValue | null>(null);

const ENTRY_CLASS =
  'radius-control flex flex-col justify-center border border-transparent px-3 py-1.5 font-medium text-sm outline-none hover:bg-card/60 focus-visible:ring-2 focus-visible:ring-ring data-[status=active]:border-primary/50 data-[status=active]:bg-card data-[status=active]:font-semibold data-[status=active]:text-foreground';

/** Links that change the settings beside them: the Ministry's own alone on top, then its Modules by use. */
function SettingsList({
  ministryId,
  general,
  modules,
  onChoose,
}: MinistrySettingsListProps) {
  const listId = useId();
  // Opened from the title, the list is under a finger.
  const height = onChoose ? 'min-h-11' : 'min-h-9';
  const groups = [
    {
      id: `${listId}used`,
      heading: m.ministry_settings_modules_used(),
      entries: modules.filter(({ use }) => use !== 'stopped'),
    },
    {
      id: `${listId}unused`,
      heading: m.ministry_settings_modules_unused(),
      entries: modules.filter(({ use }) => use === 'stopped'),
    },
  ].filter(({ entries }) => entries.length > 0);
  return (
    <div className="space-y-5">
      {general ? (
        <Link
          to={general.to}
          params={{ ministryId }}
          onClick={onChoose}
          className={cn(ENTRY_CLASS, height)}
        >
          {general.name()}
        </Link>
      ) : null}
      {groups.map(({ id, heading, entries }) => (
        <div
          key={id}
          className="space-y-1 border-t pt-4 first:border-t-0 first:pt-0"
        >
          <p id={id} className="px-[13px] pb-1 text-muted-foreground text-xs">
            {heading}
          </p>
          <ul aria-labelledby={id} className="space-y-1">
            {entries.map(({ to, name, use: usage, Hint }) => (
              <li key={to}>
                <Link
                  to={to}
                  params={{ ministryId }}
                  onClick={onChoose}
                  className={cn(
                    ENTRY_CLASS,
                    height,
                    usage === 'stopped' && 'text-muted-foreground',
                  )}
                >
                  {name()}
                  {usage === 'stopping' ? (
                    <span className="font-normal text-amber-700 text-xs dark:text-amber-300">
                      {m.ministry_module_stopping()}
                    </span>
                  ) : null}
                  {usage === 'serving' ? (
                    <span className="font-normal text-muted-foreground text-xs empty:hidden">
                      <Hint ministryId={ministryId} />
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * A Ministry's Configurações: one surface where the list is the index of the
 * settings beside it. Too narrow for both, the settings' own title opens the
 * list. With one entry there is no list; a page that isn't an entry for the
 * caller (it says why itself) gets no surface.
 */
export function MinistrySettingsSurface({
  ministryId,
  general,
  modules,
  children,
}: MinistrySettingsSurfaceProps) {
  const isPhone = !useMediaQuery(MD_MEDIA_QUERY);
  const [isListOpen, setListOpen] = useState(false);
  const titleRef = useRef<HTMLButtonElement>(null);
  const openList = useCallback(() => setListOpen(true), []);
  const entries = general ? [general, ...modules] : modules;
  const hasList = entries.length > 1;
  const context = useMemo(
    () => ({ hasList, isListOpen, openList, titleRef }),
    [hasList, isListOpen, openList],
  );
  // From the matches, as the page inside is: the address alone can be ahead of it.
  const isEntryOpen = useMatches({
    select: (matches) =>
      entries.some(({ to }) => matches.some(({ fullPath }) => fullPath === to)),
  });
  if (!isEntryOpen) return children;
  const list = { ministryId, general, modules };
  return (
    <MinistrySettingsContext value={context}>
      <FormControlSizeProvider size={isPhone ? 'touch' : 'default'}>
        <div className="@container/entries">
          <div
            className={cn(
              'surface-panel',
              hasList && 'grid @2xl/entries:grid-cols-[13rem_minmax(0,1fr)]',
            )}
          >
            {hasList ? (
              <nav
                aria-label={m.ministry_tab_settings()}
                className="@2xl/entries:block hidden rounded-s-[var(--radius-xl)] border-e bg-muted/70 p-2 pt-5"
              >
                <div className="sticky top-5">
                  <SettingsList {...list} />
                </div>
              </nav>
            ) : null}
            <div className="@container min-w-0 space-y-5 p-4">{children}</div>
          </div>
        </div>
      </FormControlSizeProvider>
      <MobileDrawer
        open={isListOpen}
        onOpenChange={setListOpen}
        title={m.ministry_tab_settings()}
        description={m.ministry_settings_change_entry_hint()}
        finalFocus={titleRef}
      >
        <nav aria-label={m.ministry_tab_settings()}>
          <SettingsList {...list} onChoose={() => setListOpen(false)} />
        </nav>
      </MobileDrawer>
    </MinistrySettingsContext>
  );
}

/** The title of the open entry; where the list has no room beside it, also the button that opens the list. */
export function MinistrySettingsHeading({
  id,
  name,
}: MinistrySettingsHeadingProps) {
  const context = use(MinistrySettingsContext);
  if (!context?.hasList)
    return (
      <h2 id={id} className="font-semibold text-lg">
        {name}
      </h2>
    );
  return (
    <h2
      id={id}
      aria-label={name}
      className="flex min-h-11 @max-2xl/entries:w-full items-center font-semibold text-lg"
    >
      <span className="@max-2xl/entries:hidden">{name}</span>
      <button
        ref={context.titleRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={context.isListOpen}
        onClick={context.openList}
        className="radius-control flex @2xl/entries:hidden min-h-11 w-full items-center justify-between gap-3 border bg-background px-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {name}
        <span className="flex shrink-0 items-center gap-1 font-normal text-muted-foreground text-sm">
          {m.ministry_settings_change_entry()}
          <ChevronDown aria-hidden className="size-4" />
        </span>
      </button>
    </h2>
  );
}
