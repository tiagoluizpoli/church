import { describe, expect, it } from 'vitest';
import { accountPhotoUrl } from '@/modules/core/application/account-photo-url';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

const objectStorage = new InMemoryObjectStorage();
const userId = 'ana' as UserId;
const FILE = 'photo/0f8fad5b-d9cb-469f-a165-70867728950e.webp';

describe('accountPhotoUrl', () => {
  it('builds the address of the User’s own photo key', () => {
    const key = `public/users/ana/${FILE}`;

    expect(accountPhotoUrl({ objectStorage, userId, key })).toBe(
      `https://storage.test/church/${key}`,
    );
  });

  it.each([
    ['nothing stored', null],
    ['nothing selected', undefined],
    ['an outside address', 'https://tracker.example/pixel.png'],
    ['another User’s photo', `public/users/bia/${FILE}`],
    ['another file of the User’s', 'public/users/ana/photo/avatar.png'],
  ])('is null for %s', (_case, key) => {
    expect(accountPhotoUrl({ objectStorage, userId, key })).toBeNull();
  });
});
