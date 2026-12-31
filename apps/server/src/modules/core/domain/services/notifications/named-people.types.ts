import type { UserId } from '../../branded-ids/user-id';

/**
 * One person a stored Notification or queued message names, and the
 * top-level fields that hold their name, their own words and their IDs.
 */
export interface NamedPerson {
  userId: string;
  names: string[];
  words: string[];
  ids: string[];
}

/** The fields of a kind that hold one person: their name, their own words and their IDs. */
export interface NamedFields {
  names?: readonly string[];
  words?: readonly string[];
  ids?: readonly string[];
}

/** Each kind's people, by the part they play in it ("actor", "requester"…). */
export type NamedFieldsByKind = Partial<
  Record<string, Readonly<Record<string, NamedFields>>>
>;

/** Who plays each part in one message; a part nobody plays is left out or null. */
export type NamedRoles = Readonly<Record<string, UserId | null | undefined>>;

export interface ResolveNamedPeopleInput {
  declared: NamedFieldsByKind;
  kind: string;
  named?: NamedRoles;
}

export interface WithoutNameInput {
  /** A payload's `data` or `facts`, a Notification's `data`, or a prepared email's payload. */
  value: unknown;
  entry: NamedPerson;
  /** What a deleted person's name reads as. */
  deletedName: string;
}

export interface NamedListEntriesInput {
  /** The list field, such as `ministryOffers`. */
  listPath: string;
  /** The name field of each of its items. */
  field: string;
  /** Whose name each item shows, in the list's order; null for nobody's. */
  userIds: readonly (string | null)[];
}

export interface NamedPeopleWithoutInput {
  namedPeople: readonly NamedPerson[];
  userId: string;
}
