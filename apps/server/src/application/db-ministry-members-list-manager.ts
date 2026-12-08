import type {
  DbMinistryMembersListManagerDependencies,
  IMinistryMembersListManager,
  ListMinistryCandidatesRequest,
  ListMinistryMembersRequest,
  SummarizeMinistryRequest,
} from '../domain/contracts/application/ministry-members-list-manager';
import type { MinistryMembersRepository } from '../domain/contracts/infrastructure/ministry-members.repository';
import type {
  MinistryCandidatesPage,
  MinistryMembersPage,
  MinistrySummaryCounts,
} from '../domain/entities/ministry-member';

/** A Ministry's Membros tab: who serves there, with the same page size as the people list. */
export class DbMinistryMembersListManager
  implements IMinistryMembersListManager
{
  private readonly ministryMembersRepository: MinistryMembersRepository;
  private readonly defaultPageSize: number;

  constructor({
    ministryMembersRepository,
    config,
  }: DbMinistryMembersListManagerDependencies) {
    this.ministryMembersRepository = ministryMembersRepository;
    this.defaultPageSize = config.people.pageSize;
  }

  summarize(
    request: SummarizeMinistryRequest,
  ): Promise<MinistrySummaryCounts | undefined> {
    return this.ministryMembersRepository.summarize(request);
  }

  list({
    limit,
    ...request
  }: ListMinistryMembersRequest): Promise<MinistryMembersPage | undefined> {
    return this.ministryMembersRepository.list({
      ...request,
      limit: limit ?? this.defaultPageSize,
    });
  }

  listCandidates({
    limit,
    ...request
  }: ListMinistryCandidatesRequest): Promise<
    MinistryCandidatesPage | undefined
  > {
    return this.ministryMembersRepository.listCandidates({
      ...request,
      limit: limit ?? this.defaultPageSize,
    });
  }
}
