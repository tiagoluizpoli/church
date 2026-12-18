import { nowAsDate } from '@lunalabs/time';
import type { MinistryId } from '../domain/branded-ids/ministry-id';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type {
  ActionableRow,
  DbInvitationListManagerDependencies,
  GetInvitationRequest,
  IInvitationListManager,
  ListInvitationsRequest,
  WithActions,
  WithActionsInput,
} from '../domain/contracts/application/invitation-list-manager';
import type { InvitationListRepository } from '../domain/contracts/infrastructure/invitation-list.repository';
import type {
  InvitationDetail,
  InvitationListPage,
} from '../domain/entities/invitation-list-item';

/** An admin offer has no Ministry, so a Ministry leader never manages it. */
const ADMIN_OFFER = { ministryId: null, ministryAccessLevel: null };

export class DbInvitationListManager implements IInvitationListManager {
  private readonly invitationListRepository: InvitationListRepository;
  private readonly authorityManager: IAuthorityManager;
  private readonly defaultPageSize: number;

  constructor({
    invitationListRepository,
    authorityManager,
    defaultPageSize,
  }: DbInvitationListManagerDependencies) {
    this.invitationListRepository = invitationListRepository;
    this.authorityManager = authorityManager;
    this.defaultPageSize = defaultPageSize;
  }

  async list({
    churchId,
    userId,
    actor,
    visibleTo,
    filters,
    cursor,
    limit,
  }: ListInvitationsRequest): Promise<InvitationListPage> {
    const page = await this.invitationListRepository.list({
      churchId,
      visibleTo,
      filters,
      cursor,
      limit: limit ?? this.defaultPageSize,
      now: nowAsDate(),
    });
    return {
      ...page,
      items: await this.withActions({
        churchId,
        userId,
        actor,
        rows: page.items,
      }),
    };
  }

  async get({
    churchId,
    userId,
    actor,
    visibleTo,
    kind,
    id,
  }: GetInvitationRequest): Promise<InvitationDetail | undefined> {
    const row = await this.invitationListRepository.get({
      churchId,
      visibleTo,
      kind,
      id,
      now: nowAsDate(),
    });
    if (!row) return undefined;
    const [item] = await this.withActions({
      churchId,
      userId,
      actor,
      rows: [row],
    });
    return item;
  }

  /** The caller's own action facts on each row, from one authority read. */
  private async withActions<R extends ActionableRow>({
    churchId,
    userId,
    actor,
    rows,
  }: WithActionsInput<R>): Promise<WithActions<R>[]> {
    const invitations = rows.map(({ kind, ministryId, ministryAccessLevel }) =>
      kind === 'ministry'
        ? {
            ministryId: ministryId as MinistryId,
            ministryAccessLevel: ministryAccessLevel ?? null,
          }
        : ADMIN_OFFER,
    );
    const manageable = await this.authorityManager.canManageInvitations({
      churchId,
      userId,
      actor,
      invitations,
    });
    return rows.map(({ parentPending, ...row }, index) => {
      const actionable = row.status === 'pending' && manageable[index] === true;
      return {
        ...row,
        canResend: actionable && parentPending,
        canRevoke: actionable,
      };
    });
  }
}
