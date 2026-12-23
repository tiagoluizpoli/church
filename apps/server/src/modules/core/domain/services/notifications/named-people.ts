import type {
  NamedPeopleWithoutInput,
  NamedPerson,
  ResolveNamedPeopleInput,
  WithoutNameInput,
} from './named-people.types';

/**
 * The record a message is written with (spec #1545, section 8): each part
 * the kind declares, with who plays it. A part it doesn't declare is a
 * programming error, so a message can never name someone it can't clean.
 */
export function resolveNamedPeople({
  declared,
  kind,
  named = {},
}: ResolveNamedPeopleInput): NamedPerson[] {
  const parts = declared[kind] ?? {};
  const people: NamedPerson[] = [];
  for (const [part, userId] of Object.entries(named)) {
    const fields = parts[part];
    if (!fields) {
      throw new Error(`Notification kind "${kind}" declares no "${part}"`);
    }
    if (!userId) continue;
    people.push({
      userId,
      names: [...(fields.names ?? [])],
      words: [...(fields.words ?? [])],
      ids: [...(fields.ids ?? [])],
    });
  }
  return people;
}

/** The record without the deleted person's entries. */
export function namedPeopleWithout({
  namedPeople,
  userId,
}: NamedPeopleWithoutInput): NamedPerson[] {
  return namedPeople.filter((entry) => entry.userId !== userId);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The value as it reads once the person is deleted: each name field reads
 * `deletedName`, their own words are gone and their IDs are null. A path
 * `list.field` reaches into each object of an array; there the name is
 * replaced only where it is theirs, since others may share the list.
 */
export function withoutName({
  value,
  entry,
  deletedName,
  name,
}: WithoutNameInput): unknown {
  if (!isRecord(value)) return value;
  const cleaned: Record<string, unknown> = { ...value };
  for (const word of entry.words) delete cleaned[word];
  for (const id of entry.ids) {
    if (id in cleaned) cleaned[id] = null;
  }
  for (const path of entry.names) {
    const [field = '', nested] = path.split('.');
    const current = cleaned[field];
    if (nested === undefined) {
      if (field in cleaned) cleaned[field] = deletedName;
    } else if (Array.isArray(current)) {
      // shortcut: a list item is matched by the name it shows, so an older
      // name or a namesake is missed or caught; freeze each item's user ID
      // if lists ever name more than one person.
      cleaned[field] = current.map((item) =>
        isRecord(item) && item[nested] === name
          ? { ...item, [nested]: deletedName }
          : item,
      );
    }
  }
  return cleaned;
}
