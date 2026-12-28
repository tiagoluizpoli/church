import type { ReactNode } from 'react';
import type { EventEditorBlock } from './event-editor.utils';
import type { GetCycle200EventsItem } from '@/infrastructure/api/churchAPI.schemas';

export interface UpdateBlockInput {
  blocks: EventEditorBlock[];
  key: string;
  patch: Partial<EventEditorBlock>;
}

export interface EventDetailsFormProps {
  cycleId: string;
  graph: GetCycle200EventsItem;
  /** Beside Salvar and Cancelar. */
  actions?: ReactNode;
}
