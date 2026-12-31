import type { Instant } from '@lunalabs/time';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type {
  IProfileSeeder,
  ParticipationSeedPlan,
  ProfileSeederEntry,
} from '../../services/church-identity/profile-seeder.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { TemplateTimeBlockId } from '@/modules/core/domain/branded-ids/template-time-block-id';
import type { ActuallyServesRepository } from '@/modules/core/domain/contracts/infrastructure/actually-serves.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { DefaultDirection } from '@/modules/core/domain/entities/ministry';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { UsualSetupRepository } from '@/modules/scheduling/domain/contracts/infrastructure/usual-setup.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** The Church's Usual setup as read inside the seeding transaction. */
export interface UsualSetupSeedContext {
  entriesByMinistry: Map<MinistryId, ProfileSeederEntry[]>;
  /** Active Ministries only; a Ministry absent here is never seeded. */
  directionByMinistry: Map<MinistryId, DefaultDirection>;
  globalDefaultAllIn: boolean;
  timeZone: string;
}

/** An actual EventTimeBlock copy; its bounds are never changed by seeding. */
export interface StaffingSeedEventTimeBlock {
  eventId: EventId;
  eventTimeBlockId: EventTimeBlockId;
  sourceTemplateTimeBlockId?: TemplateTimeBlockId;
  startTime: Instant;
  endTime: Instant;
}

export interface LoadUsualSetupSeedContextInput {
  churchId: ChurchId;
  timeZone: string;
  /**
   * True leaves out every Ministry not serving Volunteer Scheduling, so Open
   * starts nothing for a Stopping or stopped one. A leader's own opt-in keeps
   * them all: whether that block may be turned on is decided before.
   */
  servingOnly: boolean;
  tx: TransactionContext;
}

export interface SeedStaffingInput {
  churchId: ChurchId;
  eventTimeBlocks: StaffingSeedEventTimeBlock[];
  setup: UsualSetupSeedContext;
  tx: TransactionContext;
}

export interface SeedParticipationBlockInput {
  churchId: ChurchId;
  participation: MinistryParticipation;
  block: StaffingSeedEventTimeBlock;
  setup: UsualSetupSeedContext;
  tx: TransactionContext;
}

export interface PlanForInput {
  ministryId: MinistryId;
  block: StaffingSeedEventTimeBlock;
  setup: UsualSetupSeedContext;
}

export interface WritePlanInput extends IncludedPlan {
  churchId: ChurchId;
  tx: TransactionContext;
}

export interface IncludedPlan {
  block: StaffingSeedEventTimeBlock;
  participation: MinistryParticipation;
  plan: ParticipationSeedPlan;
}

export interface UsualSetupStaffingSeederDependencies {
  participationRepository: MinistryParticipationRepository;
  actuallyServesRepository: ActuallyServesRepository;
  shiftRepository: ShiftRepository;
  usualSetupRepository: UsualSetupRepository;
  ministryRepository: MinistryRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  profileSeeder: IProfileSeeder;
}

/**
 * Pre-fills inclusions, Shifts and positive ShiftRequirements from the Usual
 * setup, inside the caller's transaction.
 */
export interface IUsualSetupStaffingSeeder {
  loadSetup(
    input: LoadUsualSetupSeedContextInput,
  ): Promise<UsualSetupSeedContext>;
  plannedMinistryIds(input: SeedStaffingInput): Promise<Set<MinistryId>>;
  seed(input: SeedStaffingInput): Promise<void>;
  /** Seeds one block of one participation; false when the setup policy excludes it. */
  seedParticipationBlock(input: SeedParticipationBlockInput): Promise<boolean>;
}
