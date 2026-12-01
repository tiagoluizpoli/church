import type { Progress as ProgressPrimitive } from '@base-ui/react/progress';

export interface ProgressProps extends ProgressPrimitive.Root.Props {
  trackClassName?: string;
  /** E.g. a status colour in place of the primary fill. */
  indicatorClassName?: string;
}
