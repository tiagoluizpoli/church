import type {
  NamedFieldsByKind,
  NamedPerson,
} from '../../services/notifications/named-people.types';
import type { AccountDeletionRepository } from '@/modules/core/domain/contracts/infrastructure/account-deletion.repository';
import type { EmailPreparer } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { NamedMessageRepository } from '@/modules/core/domain/contracts/infrastructure/named-message.repository';

/** What the Supporting Modules' share is built from. */
export interface NotificationsAccountDeletionShareDependencies {
  repository: AccountDeletionRepository;
  namedMessages: NamedMessageRepository;
  /** Prepares a stored email again from its cleaned payload, in its own language. */
  emailPreparer: EmailPreparer;
  /** Which fields of each kind name a person. */
  namedFields: NamedFieldsByKind;
  /** What a deleted person's name reads as, in the Church's language. */
  deletedName: string;
  /** How long a row handed back mid-send waits, so its old sender gives up first. */
  processingLeaseMs: number;
}

/** One value as it reads without the person: their entries of a message's record applied. */
export interface CleanNamedValueInput {
  value: unknown;
  entries: NamedPerson[];
  /** Their account's name. */
  name: string;
}
