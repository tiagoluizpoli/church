import { NotFoundError } from '@lunalabs/building-blocks';
import { now, toDate } from '@lunalabs/time';
import type { MinistryId } from '../domain/branded-ids/ministry-id';
import type {
  ArchiveMinistryInput,
  CreateMinistryInput,
  DbMinistryManagerDependencies,
  GetActiveMinistryInput,
  IMinistryManager,
  ListMinistryPageRequest,
  MinistryPage,
  MinistrySummary,
  RenameMinistryInput,
  SummarizeMinistriesInput,
} from '../domain/contracts/application/ministry-manager';
import type { IServedModule } from '../domain/contracts/application/served-module';
import type {
  ListVisibleMinistriesInput,
  MinistryRepository,
} from '../domain/contracts/infrastructure/ministry.repository';
import type { MinistryInvitationRepository } from '../domain/contracts/infrastructure/ministry-invitation.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { SectorRepository } from '../domain/contracts/infrastructure/sector.repository';
import type { Ministry } from '../domain/entities/ministry';
import { MinistryInUseError } from '../domain/errors/ministry-in-use';
import { revokeMinistryHalf } from './invitation-revocation';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export class DbMinistryManager implements IMinistryManager {
  private readonly ministryRepo: MinistryRepository;
  private readonly invitationRepo: MinistryInvitationRepository;
  private readonly churchAccessRepository: DbMinistryManagerDependencies['churchAccessRepository'];
  private readonly unitOfWork: UnitOfWork;
  private readonly sectorRepo: SectorRepository;
  private readonly roleRepo: RoleRepository;
  private readonly servedModules: IServedModule[];

  constructor({
    ministryRepo,
    invitationRepo,
    churchAccessRepository,
    unitOfWork,
    sectorRepo,
    roleRepo,
    servedModules,
  }: DbMinistryManagerDependencies) {
    this.ministryRepo = ministryRepo;
    this.invitationRepo = invitationRepo;
    this.churchAccessRepository = churchAccessRepository;
    this.unitOfWork = unitOfWork;
    this.sectorRepo = sectorRepo;
    this.roleRepo = roleRepo;
    this.servedModules = servedModules;
  }

  async summarize({
    churchId,
    modulesOn,
    ministries,
  }: SummarizeMinistriesInput): Promise<Map<MinistryId, MinistrySummary>> {
    const ministryIds = ministries.map((ministry) => ministry.id);
    const [sectorCounts, roleCounts, needingReview] = await Promise.all([
      this.sectorRepo.countActiveByMinistry({ churchId, ministryIds }),
      this.roleRepo.countActiveByMinistry({ churchId, ministryIds }),
      this.ministryRepo.listNeedingReviewIds({
        churchId,
        modulesOn,
        ministryIds,
      }),
    ]);
    const reviewIds = new Set(needingReview);
    return new Map(
      ministryIds.map((id) => [
        id,
        {
          sectorCount: sectorCounts.get(id) ?? 0,
          roleCount: roleCounts.get(id) ?? 0,
          needsReview: reviewIds.has(id),
        },
      ]),
    );
  }

  async listPage({
    churchId,
    modulesOn,
    visibleTo,
    search,
    status,
    cursor,
    limit,
  }: ListMinistryPageRequest): Promise<MinistryPage> {
    const page = await this.ministryRepo.listPage({
      churchId,
      modulesOn,
      visibleTo,
      search,
      status,
      cursor,
      limit,
    });
    const summaries = await this.summarize({
      churchId,
      modulesOn,
      ministries: page.ministries,
    });
    return { ...page, summaries };
  }

  async listVisible(input: ListVisibleMinistriesInput): Promise<Ministry[]> {
    return this.ministryRepo.listVisible(input);
  }

  async getActive({
    churchId,
    ministryId,
  }: GetActiveMinistryInput): Promise<Ministry> {
    const ministry = await this.ministryRepo.getById({
      churchId,
      id: ministryId,
    });
    if (ministry.deletedAt) {
      throw new NotFoundError(`Ministry not found: ${ministryId}`);
    }
    return ministry;
  }

  /** One transaction: the Ministry and every served Module's part of it, or nothing. */
  async create({ churchId, name }: CreateMinistryInput): Promise<Ministry> {
    return this.unitOfWork.run(async (tx) => {
      const created = await this.ministryRepo.create({ churchId, name, tx });
      for (const module of this.servedModules) {
        await module.onMinistryCreated({
          churchId,
          ministryId: created.id,
          tx,
        });
      }
      return created;
    });
  }

  async rename(input: RenameMinistryInput): Promise<Ministry> {
    return this.ministryRepo.rename(input);
  }

  async archive({
    churchId,
    ministryId,
    callerId,
  }: ArchiveMinistryInput): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      // The Church first, as Account deletion takes it: revoking writes the
      // caller's User ID, which waits on a deletion's lock on that User.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      // The update lock waits for in-flight new-use writes (share locks) and
      // makes later ones see the archive, so the check below cannot go stale.
      const ministry = await this.ministryRepo.lockActive({
        churchId,
        ministryId,
        strength: 'update',
        tx,
      });
      const archivedAt = now();
      const cycles = await this.ministryRepo.listUnendedParticipationCycles({
        churchId,
        ministryId,
        now: archivedAt,
        tx,
      });
      if (cycles.length > 0) {
        const held = new Set<string>();
        for (const module of this.servedModules) {
          for (const cycleId of await module.listHeldCycles({
            churchId,
            ministryId,
            now: archivedAt,
            tx,
          })) {
            held.add(cycleId);
          }
        }
        throw new MinistryInUseError({
          blockers: cycles.map(({ cycleId, cycleName }) => ({
            kind: 'cycle',
            ministryId,
            ministryName: ministry.name,
            cycleId,
            cycleName,
            held: held.has(cycleId),
          })),
        });
      }
      await this.ministryRepo.archive({ churchId, ministryId, archivedAt, tx });
      // Ministry row first, then each Church Invitation in id order, then
      // halves — the lock order every invitation lifecycle transition shares.
      const revocation = {
        actorId: callerId,
        at: toDate({ instant: archivedAt }),
        reason: 'ministry-archived' as const,
      };
      const pending = await this.invitationRepo.listPendingInMinistry({
        churchId,
        ministryId,
        tx,
      });
      for (const half of pending) {
        await revokeMinistryHalf({
          repo: this.invitationRepo,
          churchId,
          ministryInvitationId: half.id,
          churchInvitationId: half.churchInvitationId,
          revocation,
          tx,
        });
      }
    });
  }
}
