import type { EventEditorCycleRange } from './event-editor.utils';
import type {
  GetCycle200Cycle,
  GetCycle200EventsItem,
} from '@/infrastructure/api/churchAPI.schemas';

export interface EventEditPageProps {
  cycleId: string;
  eventId: string;
}

export interface EventEditFormProps {
  cycleId: string;
  cycle: EventEditorCycleRange;
  graph: GetCycle200EventsItem;
}

export interface FindGraphInput {
  events: GetCycle200EventsItem[];
  eventId: string;
}

export interface EditsSentDetailsInput {
  cycle: GetCycle200Cycle;
  graph: GetCycle200EventsItem | undefined;
}

export interface IsReadOnlyInput {
  cycle: GetCycle200Cycle;
  graph: GetCycle200EventsItem;
}
