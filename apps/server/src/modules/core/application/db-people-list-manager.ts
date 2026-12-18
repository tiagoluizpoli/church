import { MinistryId } from '../domain/branded-ids/ministry-id';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type {
  DbPeopleListManagerDependencies,
  GetPersonRequest,
  IPeopleListManager,
  ListPeopleRequest,
  PersonDetailResult,
} from '../domain/contracts/application/people-list-manager';
import type { PeopleListRepository } from '../domain/contracts/infrastructure/people-list.repository';
import type { PeopleListPage } from '../domain/entities/people-list-item';

export class DbPeopleListManager implements IPeopleListManager {
  private readonly peopleListRepository: PeopleListRepository;
  private readonly authorityManager: IAuthorityManager;
  private readonly defaultPageSize: number;

  constructor({
    peopleListRepository,
    authorityManager,
    config,
  }: DbPeopleListManagerDependencies) {
    this.peopleListRepository = peopleListRepository;
    this.authorityManager = authorityManager;
    this.defaultPageSize = config.people.pageSize;
  }

  async get(
    request: GetPersonRequest,
  ): Promise<PersonDetailResult | undefined> {
    const { churchId, visibleTo } = request;
    // One question, two uses: who may change it is who is told of it. Asked
    // about somebody else whoever the person is: nobody gives themselves
    // Administrador, yet the Owner and an Admin still read their own Church
    // access, and an Admin lowers themselves with the drop permission.
    const canChangeChurchAccess = visibleTo.access.can({
      permission: 'core:access-roles.change',
      record: {
        churchId,
        ministryId: null,
        accessRole: 'admin',
        isSelf: false,
      },
    });
    const record = await this.peopleListRepository.get({
      ...request,
      tellsChurchAccess: canChangeChurchAccess,
    });
    if (!record) return undefined;
    const { userId, ...person } = record;
    // Presentation hints only, from the same gatekeeper rules the mutations use.
    const hints = await this.authorityManager.canManageMinistryMemberships({
      churchId,
      userId: request.callerId,
      actor: request.callerActor,
      targets: person.ministries.map((card) => ({
        ministryId: MinistryId.from(card.ministryId),
        subjectUserId: userId,
        ministryAccessLevel: card.ministryAccessLevel,
      })),
    });
    return {
      person: {
        ...person,
        ministries: person.ministries.map((card, index) => {
          const hint = hints[index];
          return {
            ...card,
            canEditRoles: hint?.editRoles ?? false,
            canChangeMinistryAccess: hint?.changeLevel ?? false,
            canEndMembership: hint?.endMembership ?? false,
          };
        }),
      },
      canChangeChurchAccess,
    };
  }

  list({ limit, ...request }: ListPeopleRequest): Promise<PeopleListPage> {
    return this.peopleListRepository.list({
      ...request,
      limit: limit ?? this.defaultPageSize,
    });
  }
}
