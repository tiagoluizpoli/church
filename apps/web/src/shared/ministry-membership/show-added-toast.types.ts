import type { AddMinistryMember201 } from '@/infrastructure/api/churchAPI.schemas';

export interface ShowAddedToastInput {
  /** The add's answer. */
  added: AddMinistryMember201;
  /** The person added, by the name people know them. */
  name: string;
  /** Invalidates the same reads as the add; runs after an undo, refused or not. */
  refresh: () => Promise<unknown>;
}
