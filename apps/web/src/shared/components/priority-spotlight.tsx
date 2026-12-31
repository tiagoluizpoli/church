import { m } from '@church/i18n/messages';
import type { PrioritySpotlightProps } from './priority-spotlight.types';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** The spotlight's one action, full width in the glass tile. */
export const priorityActionClass = cn(
  buttonVariants({ size: 'touch' }),
  'dash-cta w-full',
);

/** What needs the leader or admin, in the spotlight card: the sentence, and in the glass tile the fact behind it and the way in. */
export function PrioritySpotlight({ content }: PrioritySpotlightProps) {
  const { sentence, action, fact, icon: Icon } = content;
  return (
    <section
      aria-labelledby="home-priority"
      className="@container priority-dash surface-panel h-full p-4 md:p-5"
    >
      <div className="grid h-full @3xl:grid-cols-[minmax(0,1fr)_auto] content-between @3xl:items-center gap-4">
        <div className="grid min-w-0 gap-3">
          <h3
            id="home-priority"
            className="flex items-center gap-2.5 font-semibold text-base"
          >
            <span className="dash-chip" data-tone="answer">
              <Icon aria-hidden className="size-4" />
            </span>
            {m.home_priority()}
          </h3>
          <p className="text-balance font-semibold text-xl leading-snug md:text-2xl">
            {sentence}
          </p>
        </div>
        <div className="dash-stub radius-surface flex @3xl:w-64 flex-col items-center gap-3 p-4 text-center">
          {fact ? (
            <span className="grid w-full gap-1.5">
              <span className="flex items-baseline justify-center gap-2">
                <span className="font-semibold text-4xl tabular-nums tracking-tight">
                  {fact.share}%
                </span>
                <span className="text-muted-foreground">{fact.unit}</span>
              </span>
              <span
                aria-hidden
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${fact.share}%` }}
                />
              </span>
              <span className="text-muted-foreground text-sm">
                {fact.caption}
              </span>
            </span>
          ) : null}
          {action}
        </div>
      </div>
    </section>
  );
}
