import type { AppConfig } from '@church/app-config';
import type { ObjectStorage } from '@lunalabs/file-storage';
import { fromDate, nowAsDate } from '@lunalabs/time';
import { accountPhotoPrefix } from '../domain/account-photo';
import type { ChurchId } from '../domain/branded-ids/church-id';
import { churchLogoPrefix } from '../domain/church-logo';
import type {
  AccountDeletionAttemptInput,
  AccountDeletionAttemptOutcome,
  AccountDeletionConsequences,
  AccountDeletionRunInput,
  AccountDeletionRunOutcome,
  AfterDeletionInput,
  DbAccountDeletionManagerDependencies,
  DeleteAccountInput,
  DeleteAccountOutcome,
  DeleteUnderInput,
  DescribeAccountDeletionInput,
  IAccountDeletionManager,
  NamedAccountDeletionRefusal,
  NameRefusalsInput,
  OperatorAccountDeletionPreview,
  OperatorDeleteAccountInput,
  OperatorDeleteAccountOutcome,
  RemoveAccountPhotosInput,
  RemoveChurchFilesInput,
} from '../domain/contracts/application/account-deletion-manager';
import type {
  AccountDeletionChurchPart,
  AccountDeletionRefusal,
  IAccountDeletionShare,
} from '../domain/contracts/application/account-deletion-share';
import type { IChurchDeletionBilling } from '../domain/contracts/application/church-deletion-billing';
import type { IOwnershipTransferManager } from '../domain/contracts/application/ownership-transfer-manager';
import type {
  AccountDeletionChurchName,
  AccountDeletionRepository,
} from '../domain/contracts/infrastructure/account-deletion.repository';
import type { AccountDeletionLog } from '../domain/contracts/infrastructure/account-deletion-log';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type {
  AccountDeletedEmail,
  EmailSender,
} from '../domain/contracts/infrastructure/email-sender';
import type { RedemptionIdentityGateway } from '../domain/contracts/infrastructure/redemption-identity-gateway';
import {
  decideWholeChurches,
  isSoleMemberRefusal,
  soleMemberChurchIds,
} from '../domain/services/account-deletion/whole-churches';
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
  private readonly churchDeletionBilling: IChurchDeletionBilling;
  private readonly identityGateway: Pick<
    RedemptionIdentityGateway,
    'verifyPassword'
  >;
  private readonly emailSender: Pick<EmailSender, 'send'>;
  private readonly deletionLog: AccountDeletionLog;
  private readonly objectStorage: Pick<ObjectStorage, 'list' | 'delete'>;
  private readonly privacyEmail: string;
  private readonly defaultLocale: AppConfig['defaultLocale'];

  constructor({
    unitOfWork,
    repository,
    churchAccessRepository,
    ownershipTransferManager,
    shares,
    churchDeletionBilling,
    identityGateway,
    emailSender,
    deletionLog,
    objectStorage,
    config,
  }: DbAccountDeletionManagerDependencies) {
    this.unitOfWork = unitOfWork;
    this.repository = repository;
    this.churchAccessRepository = churchAccessRepository;
    this.ownershipTransferManager = ownershipTransferManager;
    this.shares = shares;
    this.churchDeletionBilling = churchDeletionBilling;
    this.identityGateway = identityGateway;
    this.emailSender = emailSender;
    this.deletionLog = deletionLog;
    this.objectStorage = objectStorage;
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
      churches: names.map(({ churchId, name, timezone }) => {
        const own = parts.filter((part) => part.churchId === churchId);
        return {
          churchId,
          churchName: name,
          timezone,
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

  async describeForOperator(
    input: DescribeAccountDeletionInput,
  ): Promise<OperatorAccountDeletionPreview> {
    const { refusals, churches } = await this.describe(input);
    const deletedChurchIds = soleMemberChurchIds({ refusals });
    const deleted = ({ churchId }: AccountDeletionChurchName) =>
      deletedChurchIds.includes(churchId);
    return {
      refusals: refusals.filter((refusal) => !isSoleMemberRefusal(refusal)),
      deletedChurches: churches
        .map(({ churchId, churchName, timezone }) => ({
          churchId,
          name: churchName,
          timezone,
        }))
        .filter(deleted),
      churches: churches.filter(
        (church) => !deletedChurchIds.includes(church.churchId),
      ),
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

    const outcome = await this.run({
      by: 'person',
      userId,
      name: account.name,
      at: now,
    });
    if (outcome.kind !== 'deleted') return outcome;
    await this.afterDeletion({
      userId,
      email: account.email,
      by: 'person',
      deletedChurchIds: [],
    });
    await this.removeAccountPhotos({ userId });
    return { kind: 'deleted' };
  }

  async deleteAccountByOperator({
    userId,
    deletedChurchIds,
    now = nowAsDate(),
  }: OperatorDeleteAccountInput): Promise<OperatorDeleteAccountOutcome> {
    const account = await this.repository.findAccount({ userId });
    if (!account) return { kind: 'gone' };
    // No password: the Platform Operator answers a request that came by email.
    const outcome = await this.run({
      by: 'operator',
      deletedChurchIds,
      userId,
      name: account.name,
      at: now,
    });
    if (outcome.kind !== 'deleted') return outcome;
    await this.afterDeletion({
      userId,
      email: account.email,
      by: 'operator',
      deletedChurchIds: outcome.deletedChurchIds,
    });
    const logoRemovalFailures = await this.removeChurchFiles({
      userId,
      deletedChurchIds: outcome.deletedChurchIds,
    });
    const photoRemovalFailed = await this.removeAccountPhotos({ userId });
    return {
      kind: 'deleted',
      deletedChurchIds: outcome.deletedChurchIds,
      logoRemovalFailures,
      photoRemovalFailed,
    };
  }

  /** Step 5's start over, at most `MAX_TRIES` times. */
  private async run(
    input: AccountDeletionRunInput,
  ): Promise<AccountDeletionRunOutcome> {
    const correlationId = crypto.randomUUID();
    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const outcome = await this.attempt({ ...input, correlationId });
      if (outcome.kind !== 'churches-changed') return outcome;
    }
    return { kind: 'try-again' };
  }

  /** Steps 2 to 10 in one transaction; nothing is written before the re-read and the refusals. */
  private attempt(
    input: AccountDeletionAttemptInput,
  ): Promise<AccountDeletionAttemptOutcome> {
    const { userId, name, at, correlationId } = input;
    return this.unitOfWork.run(async (tx) => {
      const lockedIds = await this.repository.listChurchesToLock({
        userId,
        tx,
      });
      for (const churchId of lockedIds) {
        await this.churchAccessRepository.lockChurch({ churchId, tx });
      }
      // Without the ones only locked for an invitation they sent there.
      const churchIds = await this.repository.listChurches({ userId, tx });
      if (churchIds.some((churchId) => !lockedIds.includes(churchId))) {
        return { kind: 'churches-changed' };
      }
      for (const share of this.shares) {
        await share.lock({ userId, churchIds, tx });
      }
      if (!(await this.repository.lockUser({ userId, tx }))) {
        return { kind: 'gone' };
      }
      const again = await this.repository.listChurches({ userId, tx });
      if (again.some((churchId) => !churchIds.includes(churchId))) {
        return { kind: 'churches-changed' };
      }

      const asked: AccountDeletionRefusal[] = [];
      for (const share of this.shares) {
        asked.push(...(await share.refuse({ userId, churchIds, tx })));
      }
      // W8, decided here under the Church locks: only the operator deletes a
      // sole member's Church, and only the ones it confirmed.
      const { refusals, deletedChurchIds } = decideWholeChurches({
        refusals: asked,
        confirmedChurchIds:
          input.by === 'operator' ? input.deletedChurchIds : [],
      });
      if (refusals.length > 0) {
        return {
          kind: 'refused',
          refusals: await this.nameRefusals({ refusals, tx }),
        };
      }

      for (const churchId of deletedChurchIds) {
        // Billing first, in this transaction and before the Church row goes,
        // so the Church's Bills with an amount stay (owner, item 23; Q24).
        await this.churchDeletionBilling.beforeChurchDeleted({ churchId, tx });
        for (const share of this.shares) {
          await share.deleteChurch?.({ churchId, tx });
        }
        await this.repository.deleteChurch({ churchId, tx });
      }
      const kept = churchIds.filter(
        (churchId) => !deletedChurchIds.includes(churchId),
      );
      for (const churchId of kept) {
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
          churchIds: kept,
          name,
          at: instant,
          correlationId,
          tx,
        });
      }
      const ownerless = await this.repository.listChurchesWithoutOwner({
        userId,
        churchIds: kept,
        tx,
      });
      if (ownerless.length > 0) {
        // A Church left with an Admin and no Owner: nobody could ever become its Owner again.
        throw new Error(
          `Account deletion would leave Churches without an Owner: ${ownerless.join(', ')}`,
        );
      }
      await this.repository.deleteUser({ userId, tx });
      return { kind: 'deleted', deletedChurchIds };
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
    by,
    deletedChurchIds,
  }: AfterDeletionInput): Promise<void> {
    // Read after the commit, not when it was asked: a backup taken while the
    // deletion waited on a lock still holds the account (W7).
    const committedAt = nowAsDate();
    this.deletionLog.recordDeletion({
      userId,
      deletedAt: fromDate({ date: committedAt }),
      by,
      deletedChurchIds,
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

  /**
   * After the commit: every logo file of each Church deleted whole, replaced
   * ones too. Storage isn't in the transaction, so a failure is reported, the
   * deletion stands, and the runbook removes what is left.
   */
  private async removeChurchFiles({
    userId,
    deletedChurchIds,
  }: RemoveChurchFilesInput): Promise<ChurchId[]> {
    const failures: ChurchId[] = [];
    for (const churchId of deletedChurchIds) {
      try {
        await this.deleteUnder({ prefix: churchLogoPrefix({ churchId }) });
      } catch (error) {
        failures.push(churchId);
        this.deletionLog.recordLogoRemovalFailure({
          userId,
          churchId,
          errorName: error instanceof Error ? error.name : 'Error',
        });
      }
    }
    return failures;
  }

  /**
   * After the commit, as the logo files: every file under the person's own
   * prefix, an upload's that lost the race included. A failure is reported
   * and the deletion stands; answers whether one happened.
   */
  private async removeAccountPhotos({
    userId,
  }: RemoveAccountPhotosInput): Promise<boolean> {
    try {
      await this.deleteUnder({ prefix: accountPhotoPrefix({ userId }) });
      return false;
    } catch (error) {
      this.deletionLog.recordPhotoRemovalFailure({
        userId,
        errorName: error instanceof Error ? error.name : 'Error',
      });
      return true;
    }
  }

  /** Every file under the prefix, going on past one that fails; then throws the first failure. */
  private async deleteUnder({ prefix }: DeleteUnderInput): Promise<void> {
    const failures: unknown[] = [];
    for (const key of await this.objectStorage.list({ prefix })) {
      await this.objectStorage
        .delete({ key })
        .catch((error: unknown) => failures.push(error));
    }
    if (failures.length > 0) throw failures[0];
  }
}
