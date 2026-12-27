import { createContext } from 'react';
import type { ShiftAssignmentIndex } from '../../../utils/builder/cycle-builder-assignment-index.utils';

/**
 * The board read's assignment index, for the pickers that rank people. Only an
 * open picker reads it: a write changes everyone's workload, and handing every
 * cell its ranked rows made one write re-render nearly every cell.
 */
export const BoardPickerIndexContext =
  createContext<ShiftAssignmentIndex | null>(null);

/** The cell's Shift, Event and date: the phone's picker covers the board, so it says which spot it fills. */
export const PickerSlotContext = createContext<string | undefined>(undefined);
