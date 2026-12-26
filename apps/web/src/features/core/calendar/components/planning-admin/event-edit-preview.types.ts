import type { Instant } from '@lunalabs/time';
import type { ReactNode } from 'react';
import type { bodyOf } from './event-edit-preview';
import type { EventSaveRefusal } from './event-editor.utils';
import type { BoundsRange } from './event-move-preview';
import type { CycleCalendarEventTimeBlockRow } from './planning-admin.types';

export interface EventEditPreviewProps {
  cycleId: string;
  eventId: string;
  title: string;
  start: Instant;
  end: Instant;
  /** Every block of the Event; only the active ones are edited. */
  eventTimeBlocks: CycleCalendarEventTimeBlockRow[];
  size?: 'touch' | 'icon-xs';
  /** Controlled from a row's ⋯ menu: the dialog opens with this and renders no trigger of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** One editable block: `id` is absent for a block this edit adds. */
export interface DraftBlock {
  key: string;
  id?: string;
  label: string;
  start: Instant;
  end: Instant;
}

export interface Draft {
  start: Instant;
  end: Instant;
  blocks: DraftBlock[];
}

export interface PatchBlockInput {
  key: string;
  patch: Partial<DraftBlock>;
}

export interface DraftSource {
  start: Instant;
  end: Instant;
  eventTimeBlocks: CycleCalendarEventTimeBlockRow[];
}

export type EditBody = ReturnType<typeof bodyOf>;

export interface SameBodyInput {
  left: EditBody | undefined;
  right: EditBody;
}

export interface PairDatesInput {
  key: string;
  values: Instant[];
}

export interface ShowDatesInput {
  key: string;
  /** The date field that takes focus once shown. */
  focusId: string;
}

export interface MarkInput {
  text: string;
  moved: boolean;
}

export interface PairMessages {
  /** Time-pair messages by pair key (`event` or a block key). */
  times: Map<string, string>;
  /** Label messages by block key. */
  labels: Map<string, string>;
  /** A refusal that names no field here. */
  form: string | undefined;
  /** A pair ends at or before its start: nothing to preview yet. */
  invalid: boolean;
}

export interface PairMessagesInput {
  draft: Draft;
  refusal: EventSaveRefusal | null;
}

export interface StatusLineProps {
  tone: 'success' | 'destructive';
  /** A title over a list (h4) rather than a sentence. */
  heading?: boolean;
  children: ReactNode;
}

export interface DiffLineProps {
  label: string;
  /** The stored name, when it differs from `label` it is shown struck out. */
  previousLabel?: string;
  /** `null` for a block this edit adds. */
  previous: BoundsRange | null;
  proposed: BoundsRange;
  timeZone: string;
}

export interface PairPatch {
  start?: Instant;
  end?: Instant;
}

export interface TimePairProps {
  /** Prefix for ids and test ids: `<id>-start`, `<id>-end`, `<id>-error`. */
  id: string;
  startLabel: string;
  endLabel: string;
  start: Instant;
  end: Instant;
  timeZone: string;
  startDateHidden: boolean;
  endDateHidden: boolean;
  error: string | undefined;
  otherDayLabel: string;
  /** `data-testid` prefix for the start/end fields, when not `id`. */
  testId?: string;
  onShowDates: () => void;
  onChange: (patch: PairPatch) => void;
}

export interface BlockRowProps {
  block: DraftBlock;
  position: number;
  timeZone: string;
  datesHidden: boolean;
  timeError: string | undefined;
  labelError: string | undefined;
  onShowDates: () => void;
  onPatch: (patch: Partial<DraftBlock>) => void;
  onRemove: () => void;
}
