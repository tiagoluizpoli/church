import { addMilliseconds, toDate } from '@lunalabs/time';
import type {
  AccountDeletionChurchPart,
  AccountDeletionRefusal,
  DeleteAccountShareInput,
  IAccountDeletionShare,
} from '../domain/contracts/application/account-deletion-share';
import type {
  CleanNamedValueInput,
  NotificationsAccountDeletionShareDependencies,
} from '../domain/contracts/application/notifications-account-deletion-share';
import type { AccountDeletionRepository } from '../domain/contracts/infrastructure/account-deletion.repository';
import type {
  EmailPayload,
  EmailPreparer,
} from '../domain/contracts/infrastructure/email-sender';
import type { NamedMessageRepository } from '../domain/contracts/infrastructure/named-message.repository';
import {
  namedPeopleWithout,
  resolveNamedPeople,
  withoutName,
} from '../domain/services/notifications/named-people';
import type { NamedFieldsByKind } from '../domain/services/notifications/named-people.types';

/**
 * The Supporting Modules' share: the queued and stored emails addressed to
 * them go. It runs after every Module's, which can queue one, and before
 * Core's, which erases the address it finds them by. Other people's
 * Notifications and messages that name them lose the name, their words and
 * their IDs (W2), each found by the record it was written with.
 */
export class NotificationsAccountDeletionShare
  implements IAccountDeletionShare
{
  readonly module = 'notifications';
  private readonly repository: AccountDeletionRepository;
  private readonly namedMessages: NamedMessageRepository;
  private readonly emailPreparer: EmailPreparer;
  private readonly namedFields: NamedFieldsByKind;
  private readonly deletedName: string;
  private readonly processingLeaseMs: number;

  constructor({
    repository,
    namedMessages,
    emailPreparer,
    namedFields,
    deletedName,
    processingLeaseMs,
  }: NotificationsAccountDeletionShareDependencies) {
    this.repository = repository;
    this.namedMessages = namedMessages;
    this.emailPreparer = emailPreparer;
    this.namedFields = namedFields;
    this.deletedName = deletedName;
    this.processingLeaseMs = processingLeaseMs;
  }

  async lock(): Promise<void> {}

  async refuse(): Promise<AccountDeletionRefusal[]> {
    return [];
  }

  async describe(): Promise<AccountDeletionChurchPart[]> {
    return [];
  }

  async delete({ userId, at, tx }: DeleteAccountShareInput): Promise<void> {
    await this.repository.eraseSupportingShare({ userId, tx });
    // A row being sent goes back to pending, due after its old sender's lease:
    // whatever that sender read can no longer be written (spec #1545, section 8).
    const handBackUntil = toDate({
      instant: addMilliseconds({
        instant: at,
        milliseconds: this.processingLeaseMs,
      }),
    });
    // The messages first: an inbox row is written under its message's lock.
    const named = await this.namedMessages.lockMessages({ userId, tx });
    const namedIds = new Set(named.map(({ id }) => id));
    // A message both find is cleaned once, from its own record.
    const invitationEmails = (
      await this.namedMessages.lockInvitationEmails({ userId, tx })
    ).filter(({ id }) => !namedIds.has(id));
    const found = [
      ...named.map((message) => ({
        message,
        entries: message.namedPeople.filter((entry) => entry.userId === userId),
      })),
      // A Ministry invitation's email, named through the invitation they sent,
      // never by a record of their own. A Church offer found here is one being
      // sent and not yet prepared: nothing to clean, only handed back.
      ...invitationEmails.map((message) => ({
        message,
        entries:
          message.kind === 'invitation.chained'
            ? resolveNamedPeople({
                declared: this.namedFields,
                kind: message.kind,
                named: { inviter: userId },
              })
            : [],
      })),
    ];
    for (const { message, entries } of found) {
      const { data, facts } = message.payload;
      const payload = {
        ...message.payload,
        ...(data !== undefined && {
          data: this.clean({ value: data, entries }),
        }),
        ...(facts !== undefined && {
          facts: this.clean({ value: facts, entries }),
        }),
      };
      const { emailRequest } = message;
      // Prepared again, so the stored and the waiting email read the same way.
      const prepared =
        emailRequest &&
        this.emailPreparer.prepare({
          // Its payload is the kind's own: cleaned, it still is.
          payload: this.clean({
            value: emailRequest.payload,
            entries,
          }) as EmailPayload,
          locale: emailRequest.locale,
        });
      await this.namedMessages.saveMessage({
        id: message.id,
        payload,
        emailRequest: prepared,
        namedPeople: namedPeopleWithout({
          namedPeople: message.namedPeople,
          userId,
        }),
        ...(message.status === 'processing' && { handBackUntil }),
        tx,
      });
    }
    for (const notice of await this.namedMessages.lockNotifications({
      userId,
      tx,
    })) {
      const entries = notice.namedPeople.filter(
        (entry) => entry.userId === userId,
      );
      await this.namedMessages.saveNotification({
        id: notice.id,
        data: this.clean({ value: notice.data, entries }) as Record<
          string,
          unknown
        >,
        namedPeople: namedPeopleWithout({
          namedPeople: notice.namedPeople,
          userId,
        }),
        tx,
      });
    }
  }

  private clean({ value, entries }: CleanNamedValueInput): unknown {
    return entries.reduce(
      (cleaned, entry) =>
        withoutName({
          value: cleaned,
          entry,
          deletedName: this.deletedName,
        }),
      value,
    );
  }
}
