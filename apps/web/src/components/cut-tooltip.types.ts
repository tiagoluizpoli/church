import type { ReactNode } from 'react';

export interface CutTooltipProps {
  /** The whole text. */
  content: ReactNode;
  className?: string;
  /** False when the text is already inside something Tab reaches, whose focus opens the tooltip. */
  tabbable?: boolean;
  children: ReactNode;
}
