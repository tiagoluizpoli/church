import './kind-chip.css';
import { cn } from '@/lib/utils';
import type { ToneChipProps } from '@/shared/components/tone-chip.types';

/** An icon on a soft tint of its tone, beside the words it stands for. */
export function ToneChip({
  icon: Icon,
  tone,
  className,
  children,
}: ToneChipProps) {
  return (
    <span
      aria-hidden
      className={cn('dash-chip shrink-0', className)}
      data-tone={tone}
    >
      <Icon className="size-[55%]" />
      {children}
    </span>
  );
}
