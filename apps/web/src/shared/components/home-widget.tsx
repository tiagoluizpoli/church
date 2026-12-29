import type { ReactNode } from 'react';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { HomeError } from '@/shared/components/home-error';

interface HomeWidgetProps {
  id?: string;
  title: string;
  action?: ReactNode;
  loading?: boolean;
  error?: { message: string; retry: () => void };
  empty?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** A small icon in a coloured chip before the title; `tone` picks the chip's colour. */
  icon?: ReactNode;
  tone?: 'time' | 'serve' | 'agenda' | 'notice' | 'answer';
}

export function HomeWidget({
  id,
  title,
  action,
  loading,
  error,
  empty,
  children,
  className,
  icon,
  tone,
}: HomeWidgetProps) {
  return (
    <section
      id={id}
      className={cn(
        '@container surface-panel flex h-full flex-col gap-4 p-4 md:p-5',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-2.5 font-semibold text-base">
          {icon ? (
            <span className="dash-chip" data-tone={tone}>
              {icon}
            </span>
          ) : null}
          {title}
        </h3>
        {/* One place and height on every card: a 44px target that adds none to the header. */}
        {action ? (
          <div className="-my-3 flex min-h-11 shrink-0 items-center">
            {action}
          </div>
        ) : null}
      </div>
      {loading ? (
        <Pending label={title}>
          <Skeleton className="h-20 w-full" />
        </Pending>
      ) : error ? (
        <HomeError message={error.message} onRetry={error.retry} />
      ) : (
        (children ?? empty)
      )}
    </section>
  );
}
