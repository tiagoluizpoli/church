import { describe, expect, test } from 'bun:test';
import { IMAGES_BRANCH, imageTarget, imageUrl } from '@/pr-images';

describe('imageTarget', () => {
  test('keeps one folder per PR and commit, one file per finding and side', () => {
    expect(
      imageTarget({
        pr: 12,
        commit: '0123456789abcdef',
        finding: {
          persona: 'member',
          viewport: 'phone',
          route: '/schedules/$id/edit',
        },
        side: 'diff',
      }),
    ).toBe('pr-12/0123456789ab/member-phone/schedules-$id-edit.diff.png');
  });

  test('names the root route', () => {
    expect(
      imageTarget({
        pr: 1,
        commit: 'abc',
        finding: { persona: 'signed-out', viewport: 'desktop', route: '/' },
        side: 'baseline',
      }),
    ).toBe('pr-1/abc/signed-out-desktop/root.baseline.png');
  });
});

describe('imageUrl', () => {
  test('points at the raw file on the images branch, which GitHub renders', () => {
    expect(
      imageUrl({ repo: 'o/r', target: 'pr-1/abc/x-desktop/root.diff.png' }),
    ).toBe(
      `https://raw.githubusercontent.com/o/r/${IMAGES_BRANCH}/pr-1/abc/x-desktop/root.diff.png`,
    );
  });
});
