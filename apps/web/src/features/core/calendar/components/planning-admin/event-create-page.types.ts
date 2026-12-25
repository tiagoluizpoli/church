import type { EventEditorCycleRange } from './event-editor.utils';

export interface EventCreatePageProps {
  cycleId: string;
}

export interface EventCreateFormProps {
  cycleId: string;
  cycle: EventEditorCycleRange;
}
