import type { ObjectStorage } from '@lunalabs/file-storage';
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
import { accountPhotoUrl } from './account-photo-url';

/** A Ministry's Membros tab: who serves there, with the same page size as the people list. */
export class DbMinistryMembersListManager
  implements IMinistryMembersListManager
{
  private readonly ministryMembersRepository: MinistryMembersRepository;
  private readonly objectStorage: Pick<ObjectStorage, 'publicUrl'>;
  private readonly defaultPageSize: number;

  constructor({
    ministryMembersRepository,
    objectStorage,
    config,
  }: DbMinistryMembersListManagerDependencies) {
    this.ministryMembersRepository = ministryMembersRepository;
    this.objectStorage = objectStorage;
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

  async listCandidates({
    limit,
    ...request
  }: ListMinistryCandidatesRequest): Promise<
    MinistryCandidatesPage | undefined
  > {
    const page = await this.ministryMembersRepository.listCandidates({
      ...request,
      limit: limit ?? this.defaultPageSize,
    });
    if (!page) return undefined;
    const items = page.items.map(({ userId, photoKey, ...candidate }) => ({
      ...candidate,
      photoUrl: accountPhotoUrl({
        objectStorage: this.objectStorage,
        userId,
        key: photoKey,
      }),
    }));
    return { ...page, items };
  }
}
