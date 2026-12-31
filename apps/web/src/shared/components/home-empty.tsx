import type { HomeEmptyProps } from './home-empty.types';

/** A card with nothing to show yet: what will appear here and when, so an empty card still informs. */
export function HomeEmpty({
  icon: Icon,
  tone,
  title,
  children,
}: HomeEmptyProps) {
  return (
    <div className="radius-surface flex flex-1 flex-col items-center justify-center gap-2 border border-dashed px-4 py-6 text-center">
      <span aria-hidden className="dash-chip size-10" data-tone={tone}>
        <Icon className="size-5" />
      </span>
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-pretty text-muted-foreground text-sm">
        {children}
      </p>
    </div>
  );
}
