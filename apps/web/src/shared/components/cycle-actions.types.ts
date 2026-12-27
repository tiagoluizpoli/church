import type { ComponentType } from 'react';

export interface CycleActionProps {
  name: string;
  state: 'draft' | 'open' | 'past';
}

/** What a Module puts in a Cycle page's actions row; it decides when to show. */
export type CycleAction = ComponentType<CycleActionProps>;
