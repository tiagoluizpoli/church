import type { ReactNode } from 'react';
import type { GetCycle200 } from '@/infrastructure/api/churchAPI.schemas';

export interface EventEditorPageProps {
  cycleId: string;
  /** Prefixes the page's test ids, e.g. `event-create`. */
  testId: string;
  /** A function picks the title once the Cycle is read; left out, the layout's
   * intro panel carries it. */
  title?: string | ((details: GetCycle200) => string);
  /** A function picks the copy once the Cycle is read; `null` shows none. */
  description?: string | ((details: GetCycle200) => string | null);
  children: (details: GetCycle200) => ReactNode;
}

export interface BackToCycleProps {
  cycleId: string;
}

export interface CancelToCycleProps {
  cycleId: string;
}
