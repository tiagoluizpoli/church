import type { ReactNode, RefObject } from 'react';

export interface PanelStickyInput {
  panel: RefObject<HTMLDivElement | null>;
  open: boolean;
}

export interface PreparePanelProps {
  panel: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}
