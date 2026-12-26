import type { ChurchId } from '../../branded-ids/church-id';
import type { EventTemplateId } from '../../branded-ids/event-template-id';
import type { TemplateTimeBlockId } from '../../branded-ids/template-time-block-id';
import type {
  EventTemplate,
  EventTemplateUsage,
} from '../../entities/event-template';
import type { Recurrence } from '../../recurrence';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface EventTemplateTimeBlockInput {
  /** Persisted block to update in place; absent means a new block (edit only). */
  id?: TemplateTimeBlockId;
  label: string;
  startTime: string;
  endTime: string;
  order: number;
  /** Defaults to private. */
  isPublic?: boolean;
  place?: string | null;
  /** A Church Address of the same Church; exclusive with `place`. */
  placeAddressId?: string | null;
}

export interface CreateEventTemplateInput {
  churchId: ChurchId;
  name: string;
  recurrence: Recurrence;
  blocks: EventTemplateTimeBlockInput[];
  tx?: TransactionContext;
}

export interface UpdateEventTemplateInput {
  churchId: ChurchId;
  templateId: EventTemplateId;
  name: string;
  recurrence: Recurrence;
  blocks: EventTemplateTimeBlockInput[];
  tx?: TransactionContext;
}

export interface DeleteEventTemplateInput {
  churchId: ChurchId;
  templateId: EventTemplateId;
  tx?: TransactionContext;
}

export interface ListEventTemplatesInput {
  churchId: ChurchId;
  tx?: TransactionContext;
}

export interface GetEventTemplateInput {
  churchId: ChurchId;
  templateId: EventTemplateId;
  tx?: TransactionContext;
}

export interface GetEventTemplatesByIdsInput {
  churchId: ChurchId;
  templateIds: EventTemplateId[];
  tx?: TransactionContext;
}

export interface EventTemplateRepository {
  create(input: CreateEventTemplateInput): Promise<EventTemplate>;
  update(input: UpdateEventTemplateInput): Promise<EventTemplate>;
  delete(input: DeleteEventTemplateInput): Promise<void>;
  list(input: ListEventTemplatesInput): Promise<EventTemplate[]>;
  getById(input: GetEventTemplateInput): Promise<EventTemplate>;
  getByIds(input: GetEventTemplatesByIdsInput): Promise<EventTemplate[]>;
  getUsage(input: GetEventTemplateInput): Promise<EventTemplateUsage>;
}

export interface RefuseUniqueViolationsInput<T> {
  write: Promise<T>;
}

export interface TemplateNotFoundInput {
  templateId: string;
}

export type RetainedBlockInput = EventTemplateTimeBlockInput & {
  id: TemplateTimeBlockId;
};
