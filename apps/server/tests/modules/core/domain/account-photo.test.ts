import { describe, expect, it } from 'vitest';
import {
  accountPhotoDimensionRefusal,
  accountPhotoKey,
  accountPhotoPrefix,
  isAccountPhotoKey,
} from '@/modules/core/domain/account-photo';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';

const USER = UserId.from('7d0c1f8e-4a52-4c8b-9e3a-2f6b1d9c0a11');
const PHOTO_ID = '3b9a6c2e-1f4d-4e8a-b7c5-9d0e2a1f6b34';

describe('accountPhotoDimensionRefusal', () => {
  it.each([
    [128, 128, null],
    [2048, 2048, null],
    [127, 127, 'ACCOUNT_PHOTO_TOO_SMALL'],
    [256, 255, 'ACCOUNT_PHOTO_NOT_SQUARE'],
    [255, 256, 'ACCOUNT_PHOTO_NOT_SQUARE'],
  ] as const)('%i × %i: %s', (width, height, refusal) => {
    expect(accountPhotoDimensionRefusal({ width, height })).toBe(refusal);
  });
});

describe('accountPhotoPrefix', () => {
  it("is the User's own folder, its slash included", () => {
    expect(accountPhotoPrefix({ userId: USER })).toBe(`public/users/${USER}/`);
  });

  it.each([
    '',
    ' ',
    '../churches',
  ])('refuses %j, which would reach other Users', (raw) => {
    expect(() => accountPhotoPrefix({ userId: UserId.from(raw) })).toThrow();
  });
});

describe('accountPhotoKey and isAccountPhotoKey', () => {
  it('names a WebP under the User photo folder', () => {
    expect(accountPhotoKey({ userId: USER, photoId: PHOTO_ID })).toBe(
      `public/users/${USER}/photo/${PHOTO_ID}.webp`,
    );
  });

  it.each([
    [`public/users/${USER}/photo/${PHOTO_ID}.webp`, true],
    [`public/users/${USER}0/photo/${PHOTO_ID}.webp`, false],
    [`public/users/${USER}/photo/${PHOTO_ID}.png`, false],
    [`public/users/${USER}/photo/../../x/photo/${PHOTO_ID}.webp`, false],
    [`https://tracker.test/${PHOTO_ID}.webp`, false],
    ['', false],
  ])('%s: %s', (key, expected) => {
    expect(isAccountPhotoKey({ userId: USER, key })).toBe(expected);
  });
});
