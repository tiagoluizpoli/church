import type { AppConfig } from '@church/app-config';
import { fromDate, nowAsDate } from '@lunalabs/time';
import type {
  AccountDeletionAttemptInput,
  AccountDeletionConsequences,
  AfterDeletionInput,
  DbAccountDeletionManagerDependencies,
  DeleteAccountInput,
  DeleteAccountOutcome,
  DescribeAccountDeletionInput,
  IAccountDeletionManager,
  NamedAccountDeletionRefusal,
  NameRefusalsInput,
} from '../domain/contracts/application/account-deletion-manager';
import type {
  AccountDeletionChurchPart,
  AccountDeletionRefusal,
  IAccountDeletionShare,
} from '../domain/contracts/application/account-deletion-share';
import type { IOwnershipTransferManager } from '../domain/contracts/application/ownership-transfer-manager';
import type { AccountDeletionRepository } from '../domain/contracts/infrastructure/account-deletion.repository';
import type { AccountDeletionLog } from '../domain/contracts/infrastructure/account-deletion-log';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type {
  AccountDeletedEmail,
  EmailSender,
} from '../domain/contracts/infrastructure/email-sender';
import type { RedemptionIdentityGateway } from '../domain/contracts/infrastructure/redemption-identity-gateway';
import { recipientLocale } from '../domain/services/notifications/recipient-locale';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** Step 5: a new Church under the locks rolls back and starts over, at most this many times. */
const MAX_TRIES = 3;

/**
 * The caller's own Account deletion, step by step as spec #1545 section 4
 * sets it: one transaction, whole or not at all. Each Module answers through
 * its share; the deletion itself knows none of their tables.
 */
export class DbAccountDeletionManager implements IAccountDeletionManager {
  private readonly unitOfWork: UnitOfWork;
  private readonly repository: AccountDeletionRepository;
  private readonly churchAccessRepository: ChurchAccessRepository;
  private readonly ownershipTransferManager: Pick<
    IOwnershipTransferManager,
    'cancelForDepartedReceiver'
  >;
  private readonly shares: IAccountDeletionShare[];
  private readonly identityGateway: Pick<
    RedemptionIdentityGateway,
    'verifyPassword'
  >;
  private readonly emailSender: Pick<EmailSender, 'send'>;
  private readonly deletionLog: AccountDeletionLog;
  private readonly privacyEmail: string;
  private readonly defaultLocale: AppConfig['defaultLocale'];

  constructor({
    unitOfWork,
    repository,
    churchAccessRepository,
    ownershipTransferManager,
    shares,
    identityGateway,
    emailSender,
    deletionLog,
    config,
  }: DbAccountDeletionManagerDependencies) {
    this.unitOfWork = unitOfWork;
    this.repository = repository;
    this.churchAccessRepository = churchAccessRepository;
    this.ownershipTransferManager = ownershipTransferManager;
    this.shares = shares;
    this.identityGateway = identityGateway;
    this.emailSender = emailSender;
    this.deletionLog = deletionLog;
    this.privacyEmail = config.privacyEmail;
    this.defaultLocale = config.defaultLocale;
  }

  async describe({
    userId,
    now = nowAsDate(),
  }: DescribeAccountDeletionInput): Promise<AccountDeletionConsequences> {
    const at = fromDate({ date: now });
    const churchIds = await this.repository.listChurches({ userId });
    const refusals: AccountDeletionRefusal[] = [];
    const parts: AccountDeletionChurchPart[] = [];
    for (const share of this.shares) {
      refusals.push(...(await share.refuse({ userId, churchIds })));
      parts.push(...(await share.describe({ userId, churchIds, at })));
    }
    const names = await this.repository.listChurchNames({ churchIds });
    return {
      refusals: await this.nameRefusals({ refusals }),
      churches: names.map(({ churchId, name }) => {
        const own = parts.filter((part) => part.churchId === churchId);
        return {
          churchId,
          churchName: name,
          endedMinistries: own.flatMap((part) => part.endedMinistries ?? []),
          leaderlessMinistries: own.flatMap(
            (part) => part.leaderlessMinistries ?? [],
          ),
          withdrawnAssignments: own.flatMap(
            (part) => part.withdrawnAssignments ?? [],
          ),
        };
      }),
      privacyEmail: this.privacyEmail,
    };
  }

  async deleteAccount({
    userId,
    password,
    now = nowAsDate(),
  }: DeleteAccountInput): Promise<DeleteAccountOutcome> {
    const account = await this.repository.findAccount({ userId });
    if (!account) return { kind: 'gone' };
    // Step 1, as Volunteer Transfer checks it; the route holds the attempt limit.
    const valid = await this.identityGateway.verifyPassword({
      email: account.email,
      password,
    });
    if (!valid) return { kind: 'password-mismatch' };

    const correlationId = crypto.randomUUID();
    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const outcome = await this.attempt({
        userId,
        name: account.name,
        at: now,
        correlationId,
      });
      if (outcome === 'churches-changed') continue;
      if (outcome.kind === 'deleted') {
        await this.afterDeletion({ userId, email: account.email, at: now });
      }
      return outcome;
    }
    return { kind: 'try-again' };
  }

  /** Steps 2 to 10 in one transaction; nothing is written before the re-read and the refusals. */
  private attempt({
    userId,
    name,
    at,
    correlationId,
  }: AccountDeletionAttemptInput): Promise<
    DeleteAccountOutcome | 'churches-changed'
  > {
    return this.unitOfWork.run(async (tx) => {
      const churchIds = await this.repository.listChurches({ userId, tx });
      for (const churchId of churchIds) {
        await this.churchAccessRepository.lockChurch({ churchId, tx });
      }
      for (const share of this.shares) {
        await share.lock({ userId, churchIds, tx });
      }
      if (!(await this.repository.lockUser({ userId, tx }))) {
        return { kind: 'gone' };
      }
      const again = await this.repository.listChurches({ userId, tx });
      if (again.some((churchId) => !churchIds.includes(churchId))) {
        return 'churches-changed';
      }

      const refusals: AccountDeletionRefusal[] = [];
      for (const share of this.shares) {
        refusals.push(...(await share.refuse({ userId, churchIds, tx })));
      }
      if (refusals.length > 0) {
        return {
          kind: 'refused',
          refusals: await this.nameRefusals({ refusals, tx }),
        };
      }

      for (const churchId of churchIds) {
        await this.ownershipTransferManager.cancelForDepartedReceiver({
          churchId,
          userId,
          tx,
        });
      }
      const instant = fromDate({ date: at });
      for (const share of this.shares) {
        await share.delete({
          userId,
          churchIds,
          name,
          at: instant,
          correlationId,
          tx,
        });
      }
      const ownerless = await this.repository.listChurchesWithoutOwner({
        userId,
        churchIds,
        tx,
      });
      if (ownerless.length > 0) {
        // A Church left with an Admin and no Owner: nobody could ever become its Owner again.
        throw new Error(
          `Account deletion would leave Churches without an Owner: ${ownerless.join(', ')}`,
        );
      }
      await this.repository.deleteUser({ userId, tx });
      return { kind: 'deleted' };
    });
  }

  private async nameRefusals({
    refusals,
    tx,
  }: NameRefusalsInput): Promise<NamedAccountDeletionRefusal[]> {
    const churchIds = refusals.flatMap((refusal) =>
      refusal.churchId ? [refusal.churchId] : [],
    );
    const names = await this.repository.listChurchNames({ churchIds, tx });
    return refusals.map((refusal) => ({
      ...refusal,
      churchName:
        names.find((church) => church.churchId === refusal.churchId)?.name ??
        null,
    }));
  }

  /** The log line and the final email, sent directly so the address is kept nowhere. */
  private async afterDeletion({
    userId,
    email,
    at,
  }: AfterDeletionInput): Promise<void> {
    this.deletionLog.recordDeletion({
      userId,
      deletedAt: fromDate({ date: at }),
      by: 'person',
      deletedChurchIds: [],
    });
    const locale = recipientLocale({
      recipient: { email },
      defaultLocale: this.defaultLocale,
    });
    const payload: AccountDeletedEmail = {
      kind: 'auth.account-deleted',
      to: email,
      privacyEmail: this.privacyEmail,
    };
    try {
      await this.emailSender.send({ payload, locale });
    } catch (error) {
      this.deletionLog.recordEmailFailure({
        userId,
        errorName: error instanceof Error ? error.name : 'Error',
      });
    }
  }
}
