import type { RangeBarProps } from '@/features/core/church-settings/components/range-bar.types';
import { cn } from '@/lib/utils';

/** One Member Range on the scale, over its bounds: the same in the card and in the price table. */
export function RangeBar({ isOwn }: RangeBarProps) {
  return (
    <span
      aria-hidden
      className={cn(
        'block h-1.5 rounded-full',
        isOwn ? 'bg-primary' : 'bg-primary/12',
      )}
    />
  );
}
