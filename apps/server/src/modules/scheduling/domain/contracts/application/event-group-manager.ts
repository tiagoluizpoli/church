import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type {
  EventGroupRepository,
  EventGroupSetup,
  EventGroupTemplate,
  SavedEventGroup,
} from '@/modules/scheduling/domain/contracts/infrastructure/event-group.repository';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ReadEventGroupsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
}

export interface SaveEventGroupsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  groups: SavedEventGroup[];
  catchAllName: string | null;
}

/** The setup and every EventTemplate the tab can put in a group. */
export interface EventGroupsView extends EventGroupSetup {
  templates: EventGroupTemplate[];
}

/**
 * A Ministry's Event groups. Callers have already admitted the manager; each
 * EventTemplate sits in at most one group.
 */
export interface IEventGroupManager {
  read(input: ReadEventGroupsInput): Promise<EventGroupsView>;
  /**
   * Last save wins. `NotFoundError` for a template outside the Church;
   * `MinistryNotServingError` once the Ministry stopped serving Scheduling.
   */
  save(input: SaveEventGroupsInput): Promise<EventGroupsView>;
}

export interface DbEventGroupManagerDependencies {
  eventGroupRepository: EventGroupRepository;
  ministryRepository: MinistryRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  unitOfWork: UnitOfWork;
}
