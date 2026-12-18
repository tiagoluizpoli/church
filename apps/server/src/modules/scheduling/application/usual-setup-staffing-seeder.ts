import type {
  IncludedPlan,
  IUsualSetupStaffingSeeder,
  LoadUsualSetupSeedContextInput,
  PlanForInput,
  SeedParticipationBlockInput,
  SeedStaffingInput,
  StaffingSeedEventTimeBlock,
  UsualSetupSeedContext,
  UsualSetupStaffingSeederDependencies,
  WritePlanInput,
} from '../domain/contracts/application/usual-setup-staffing-seeder';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import type { UsualSetupRepository } from '../domain/contracts/infrastructure/usual-setup.repository';
import { Shift } from '../domain/entities/shift';
import type {
  IProfileSeeder,
  ParticipationSeedPlan,
  ProfileSeederEntry,
} from '../domain/services/church-identity/profile-seeder.types';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { ActuallyServesRepository } from '@/modules/core/domain/contracts/infrastructure/actually-serves.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';

/**
 * Pre-fills inclusions, Shifts and positive ShiftRequirements from the Usual
 * setup, inside the caller's transaction. Open uses it for a whole Cycle, and
 * a leader opting into a block while preparing uses it for that block.
 * Templates apply only to a Draft, so Apply never uses it.
 */
export class UsualSetupStaffingSeeder implements IUsualSetupStaffingSeeder {
  private readonly profileSeeder: IProfileSeeder;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly actuallyServesRepository: ActuallyServesRepository;
  private readonly shiftRepository: ShiftRepository;
  private readonly usualSetupRepository: UsualSetupRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;

  constructor({
    participationRepository,
    actuallyServesRepository,
    shiftRepository,
    usualSetupRepository,
    ministryRepository,
    ministrySchedulingSettingsRepository,
    profileSeeder,
  }: UsualSetupStaffingSeederDependencies) {
    this.profileSeeder = profileSeeder;
    this.participationRepository = participationRepository;
    this.actuallyServesRepository = actuallyServesRepository;
    this.shiftRepository = shiftRepository;
    this.usualSetupRepository = usualSetupRepository;
    this.ministryRepository = ministryRepository;
    this.ministrySchedulingSettingsRepository =
      ministrySchedulingSettingsRepository;
  }

  async loadSetup({
    churchId,
    timeZone,
    servingOnly,
    tx,
  }: LoadUsualSetupSeedContextInput): Promise<UsualSetupSeedContext> {
    // Sequential: concurrent queries on one transaction connection warn in pg.
    const entries = await this.usualSetupRepository.listByChurch({
      churchId,
      tx,
    });
    const active = await this.ministryRepository.listByChurch({
      churchId,
      tx,
    });
    const ministryIds = active.map(({ id }) => id);
    const serving = servingOnly
      ? new Set(
          await this.ministrySchedulingSettingsRepository.listServing({
            churchId,
            ministryIds,
            tx,
          }),
        )
      : new Set(ministryIds);
    const ministries = active.filter(({ id }) => serving.has(id));
    const directions =
      await this.ministrySchedulingSettingsRepository.listDirections({
        churchId,
        tx,
      });

    const entriesByMinistry = new Map<MinistryId, ProfileSeederEntry[]>();
    for (const entry of entries) {
      const ministryEntries = entriesByMinistry.get(entry.ministryId) ?? [];
      ministryEntries.push({
        sourceTemplateTimeBlockId: entry.sourceTemplateTimeBlockId,
        serves: entry.serves,
        shiftSplit: entry.shiftSplit,
        headcounts: entry.headcounts,
      });
      entriesByMinistry.set(entry.ministryId, ministryEntries);
    }

    return {
      entriesByMinistry,
      directionByMinistry: new Map(
        ministries.map((ministry) => [
          ministry.id,
          directions.get(ministry.id) ?? 'all_out',
        ]),
      ),
      globalDefaultAllIn: false,
      timeZone,
    };
  }

  /**
   * The distinct active Ministries `seed` would include in at least one block,
   * planned from the same policy without writing anything.
   */
  async plannedMinistryIds({
    eventTimeBlocks,
    setup,
  }: SeedStaffingInput): Promise<Set<MinistryId>> {
    const ministryIds = new Set<MinistryId>();
    for (const ministryId of setup.directionByMinistry.keys()) {
      if (
        eventTimeBlocks.some(
          (block) => this.planFor({ ministryId, block, setup })?.include,
        )
      ) {
        ministryIds.add(ministryId);
      }
    }
    return ministryIds;
  }

  async seed(input: SeedStaffingInput): Promise<void> {
    const { churchId, eventTimeBlocks, tx } = input;
    // A pre-filled Ministry created after the Events has no participation yet.
    const eventIds = [
      ...new Set(eventTimeBlocks.map(({ eventId }) => eventId)),
    ];
    for (const ministryId of await this.plannedMinistryIds(input)) {
      await this.participationRepository.createMany({
        churchId,
        ministryId,
        eventIds,
        tx,
      });
    }
    for await (const included of this.includedPlans(input)) {
      await this.writePlan({ ...included, churchId, tx });
    }
  }

  /** Seeds one block of one participation; false when the setup policy excludes it. */
  async seedParticipationBlock({
    churchId,
    participation,
    block,
    setup,
    tx,
  }: SeedParticipationBlockInput): Promise<boolean> {
    const plan = this.planFor({
      ministryId: participation.ministryId,
      block,
      setup,
    });
    if (!plan?.include) return false;
    await this.writePlan({ churchId, participation, block, plan, tx });
    return true;
  }

  private async writePlan({
    churchId,
    block,
    participation,
    plan,
    tx,
  }: WritePlanInput): Promise<void> {
    await this.actuallyServesRepository.add({
      churchId,
      ministryId: participation.ministryId,
      eventTimeBlockId: block.eventTimeBlockId,
      tx,
    });

    const shifts = plan.shifts.map(
      (shiftPlan) =>
        new Shift({
          props: {
            churchId,
            participationId: participation.id,
            eventTimeBlockId: block.eventTimeBlockId,
            startTime: shiftPlan.startTime,
            endTime: shiftPlan.endTime,
            label: shiftPlan.label,
          },
          eventTimeBlockBounds: block,
        }),
    );
    await this.shiftRepository.createMany({ churchId, shifts, tx });

    for (const [index, shiftPlan] of plan.shifts.entries()) {
      const shift = shifts[index];
      if (!shift) continue;
      for (const headcount of shiftPlan.headcounts) {
        await this.shiftRepository.saveRequirement({
          churchId,
          shiftId: shift.id,
          participationId: participation.id,
          sectorId: headcount.sectorId,
          roleId: headcount.roleId,
          peopleNeeded: headcount.peopleNeeded,
          tx,
        });
      }
    }
  }

  private planFor({
    ministryId,
    block,
    setup,
  }: PlanForInput): ParticipationSeedPlan | undefined {
    const direction = setup.directionByMinistry.get(ministryId);
    if (!direction) return undefined;

    return this.profileSeeder.plan({
      eventTimeBlock: block,
      profileEntries: setup.entriesByMinistry.get(ministryId) ?? [],
      ministryDefaultDirection: direction,
      globalDefaultAllIn: setup.globalDefaultAllIn,
      timeZone: setup.timeZone,
    });
  }

  /** Each (block, active Ministry participation) the setup policy includes. */
  private async *includedPlans({
    churchId,
    eventTimeBlocks,
    setup,
    tx,
  }: SeedStaffingInput): AsyncGenerator<IncludedPlan> {
    const blocksByEvent = new Map<EventId, StaffingSeedEventTimeBlock[]>();
    for (const block of eventTimeBlocks) {
      const blocks = blocksByEvent.get(block.eventId) ?? [];
      blocks.push(block);
      blocksByEvent.set(block.eventId, blocks);
    }

    for (const blocks of blocksByEvent.values()) {
      const [first] = blocks;
      if (!first) continue;
      const participations = await this.participationRepository.listByEvent({
        churchId,
        eventId: first.eventId,
        tx,
      });

      for (const block of blocks) {
        for (const participation of participations) {
          const plan = this.planFor({
            ministryId: participation.ministryId,
            block,
            setup,
          });
          if (plan?.include) yield { block, participation, plan };
        }
      }
    }
  }
}
