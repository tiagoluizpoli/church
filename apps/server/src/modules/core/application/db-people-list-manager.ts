import { MinistryId } from '../domain/branded-ids/ministry-id';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type { IOwnershipTransferManager } from '../domain/contracts/application/ownership-transfer-manager';
import type {
  ChurchAccessForInput,
  ChurchAccessHints,
  DbPeopleListManagerDependencies,
  GetPersonRequest,
  IPeopleListManager,
  ListPeopleRequest,
  RoleHintInput,
} from '../domain/contracts/application/people-list-manager';
import type { PeopleListRepository } from '../domain/contracts/infrastructure/people-list.repository';
import type {
  PeopleListPage,
  PersonDetailView,
} from '../domain/entities/people-list-item';
import { ADMIN_ROLE, OWNER_ROLE } from '../domain/permissions/core-permissions';

const LEADER_ROLE = 'ministry-leader';
const CHANGE = 'core:access-roles.change';
const DROP_OWN = 'core:own-access-roles.change';
const TRANSFER = 'core:ownership.change';

/** Whether the caller may give, take away or drop this role, as the operations ask it. */
function allows({
  permission,
  visibleTo,
  churchId,
  role,
  ministryId = null,
  isSelf,
}: RoleHintInput): boolean {
  return visibleTo.access.can({
    permission,
    record: { churchId, accessRole: role, ministryId, isSelf },
  });
}

export class DbPeopleListManager implements IPeopleListManager {
  private readonly peopleListRepository: PeopleListRepository;
  private readonly authorityManager: IAuthorityManager;
  private readonly ownershipTransferManager: IOwnershipTransferManager;
  private readonly defaultPageSize: number;
  private readonly grantableRoles: readonly string[];

  constructor({
    peopleListRepository,
    authorityManager,
    ownershipTransferManager,
    config,
    grantableRoles,
  }: DbPeopleListManagerDependencies) {
    this.peopleListRepository = peopleListRepository;
    this.authorityManager = authorityManager;
    this.ownershipTransferManager = ownershipTransferManager;
    this.defaultPageSize = config.people.pageSize;
    this.grantableRoles = grantableRoles;
  }

  async get(request: GetPersonRequest): Promise<PersonDetailView | undefined> {
    const { churchId, visibleTo } = request;
    const record = await this.peopleListRepository.get(request);
    if (!record) return undefined;
    const { userId, churchAccess: stored, ...person } = record;
    const { isSelf } = stored;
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
    const ministries = person.ministries.map((card, index) => {
      const hint = hints[index];
      const leadership = {
        churchId,
        visibleTo,
        permission: DROP_OWN,
        role: LEADER_ROLE,
        ministryId: MinistryId.from(card.ministryId),
        isSelf,
      } as const;
      return {
        ...card,
        canEditRoles: hint?.editRoles ?? false,
        canChangeMinistryAccess: hint?.changeLevel ?? false,
        canEndMembership: hint?.endMembership ?? false,
        canDropLeadership:
          card.ministryAccessLevel === 'leader' && allows(leadership),
      };
    });
    const churchAccess = this.churchAccessFor({ churchId, visibleTo, stored });
    const dropsOne =
      churchAccess.roles.some((held) => held.canTakeAway) ||
      ministries.some((card) => card.canDropLeadership);
    const isTold = churchAccess.canGiveRoles || (isSelf && dropsOne);
    if (!isTold) return { ...person, ministries };
    const ownershipTransfer = await this.ownershipTransferManager.describe({
      churchId,
      userId,
      isOwner: stored.isOwner,
      callerMayTransfer: visibleTo.access.can({
        permission: TRANSFER,
        record: { churchId },
      }),
    });
    return {
      ...person,
      ministries,
      churchAccess: { ...churchAccess, ownershipTransfer },
    };
  }

  list({ limit, ...request }: ListPeopleRequest): Promise<PeopleListPage> {
    return this.peopleListRepository.list({
      ...request,
      limit: limit ?? this.defaultPageSize,
    });
  }

  /** The roles held and what the caller may do with each, by the rules the two operations ask. */
  private churchAccessFor({
    churchId,
    visibleTo,
    stored,
  }: ChurchAccessForInput): ChurchAccessHints {
    const { churchRoles, ...access } = stored;
    const { isOwner, isSelf } = access;
    const about = { churchId, visibleTo, isSelf };
    // The Owner is never given Administrador, as both operations answer.
    const isFixed = (role: string) => isOwner && role === ADMIN_ROLE;
    return {
      ...access,
      // Asked about somebody else whoever the person is: nobody gives
      // themselves Administrador, yet an Admin gives roles on their own page too.
      canGiveRoles: allows({
        ...about,
        permission: CHANGE,
        role: ADMIN_ROLE,
        isSelf: false,
      }),
      roles: [OWNER_ROLE, ...this.grantableRoles]
        .flatMap((role) => churchRoles.filter((held) => held.role === role))
        .map(({ role, since }) => {
          const asked = { ...about, role };
          const canTakeAway =
            allows({ ...asked, permission: CHANGE }) ||
            allows({ ...asked, permission: DROP_OWN });
          return { role, since, canTakeAway };
        }),
      givableRoles: this.grantableRoles.filter(
        (role) =>
          !churchRoles.some((held) => held.role === role) &&
          !isFixed(role) &&
          allows({ ...about, permission: CHANGE, role }),
      ),
    };
  }
}
