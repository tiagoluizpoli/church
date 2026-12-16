import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type {
  PublicEventCursor,
  PublicEventPage,
} from '../../entities/public-event';

export interface ListPublicEventsInput {
  churchId: ChurchId;
  /** Items past at this instant are dropped. */
  now: Instant;
  limit: number;
  after?: PublicEventCursor;
}

export interface PublicEventRepository {
  /** Ordered by start then id, filtered and paged in the query. */
  listPublicEvents(input: ListPublicEventsInput): Promise<PublicEventPage>;
}
