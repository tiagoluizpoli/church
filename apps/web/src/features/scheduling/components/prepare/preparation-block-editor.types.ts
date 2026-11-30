import type {
  HeadcountGridCatalogItem,
  HeadcountGridMinimums,
} from '@/features/scheduling/components/headcount-grid/headcount-grid';
import type { GetCycleParticipation200EventsItemEventTimeBlocksItem } from '@/infrastructure/api/churchAPI.schemas';

export interface PreparationBlockEditorProps {
  ministryId: string;
  cycleId: string;
  eventTimeBlockId: string;
}

export interface RefusedMinimums {
  sourceVersion: number;
  values: HeadcountGridMinimums;
}

export type EventTimeBlock =
  GetCycleParticipation200EventsItemEventTimeBlocksItem['eventTimeBlock'];

export interface NeighbourNames {
  full: string;
  short: string;
}

export interface NeighbourButtonProps {
  direction: 'previous' | 'next';
  /** Undefined at either end of the list. */
  names?: NeighbourNames;
  disabled: boolean;
  onClick: () => void;
}

export interface NeighbourNameInput {
  start: string;
  served: boolean;
}

export interface BlockMomentInput {
  start: string;
  timeZone: string;
}

export interface SaveTarget {
  thenOpen?: string;
}

export interface PreparationBlockFormProps {
  previousBlock?: EventTimeBlock;
  nextBlock?: EventTimeBlock;
  /** False when that neighbour is not served, which its name then says. */
  previousServed: boolean;
  nextServed: boolean;
  sourceVersion: number;
  participationId: string;
  /** Its Event or EventTimeBlock was cancelled: shown read-only, never saved. */
  cancelled: boolean;
  readOnly: boolean;
  ministryId: string;
  cycleId: string;
  block: GetCycleParticipation200EventsItemEventTimeBlocksItem;
  eventTitle: string;
  /** Ministry and Cycle, named where the list and its header are hidden. */
  context: string;
  sectors: HeadcountGridCatalogItem[];
  roles: HeadcountGridCatalogItem[];
}
