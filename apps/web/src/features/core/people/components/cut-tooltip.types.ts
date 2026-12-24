import type { ReactNode } from 'react';

export interface CutTooltipProps {
  /** The whole text. */
  content: ReactNode;
  className?: string;
  children: ReactNode;
}
