import { m } from '@church/i18n/messages';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { preparePhoto } from '@/features/core/account/utils/prepare-photo';
import { stubImageLoading } from '@/tests/setup/fake-image';

const MB = 1024 * 1024;
const BROKEN_URL = 'blob:broken';
const drawImage = vi.fn();
let canvasSizes: [number, number][] = [];

function picture(type: string, bytes = 8): File {
  const file = new File([new Uint8Array(8)], 'photo', { type });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}

beforeEach(() => {
  canvasSizes = [];
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
  ) {
    canvasSizes.push([this.width, this.height]);
    callback(new Blob(['png'], { type: 'image/png' }));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('preparePhoto', () => {
  it('refuses a file over 25 MB with the limit, before decoding it', async () => {
    stubImageLoading({ width: 1000, height: 1000 });

    const prepared = await preparePhoto(picture('image/jpeg', 25 * MB + 1));

    expect(prepared).toEqual({
      error: m.account_photo_pick_too_large({ limit: '25 MB' }),
    });
    expect(prepared.error).toContain('25 MB');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('takes a file of exactly 25 MB', async () => {
    stubImageLoading({ width: 1000, height: 1000 });
    const file = picture('image/jpeg', 25 * MB);

    expect(await preparePhoto(file)).toEqual({ file });
  });

  it.each([
    ['a PDF', 'application/pdf'],
    ['an iPhone HEIC the browser did not convert', 'image/heic'],
    ['a file with no type', ''],
  ])('names the types that work for %s', async (_, type) => {
    stubImageLoading({ width: 1000, height: 1000 });

    expect(await preparePhoto(picture(type))).toEqual({
      error: m.account_photo_unreadable(),
    });
  });

  it('names the types that work when the browser cannot decode the picture', async () => {
    URL.createObjectURL = vi.fn(() => BROKEN_URL);
    stubImageLoading({ width: 1000, height: 1000, broken: [BROKEN_URL] });

    expect(await preparePhoto(picture('image/png'))).toEqual({
      error: m.account_photo_unreadable(),
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(BROKEN_URL);
  });

  it('refuses a picture whose shorter side is under 128 px', async () => {
    stubImageLoading({ width: 1000, height: 127 });

    expect(await preparePhoto(picture('image/webp'))).toEqual({
      error: m.account_photo_pick_too_small(),
    });
  });

  it('refuses a picture whose shorter side falls under 128 px once shrunk', async () => {
    // 4096 × 200 becomes 2048 × 100: no 128 px square fits.
    stubImageLoading({ width: 4096, height: 200 });

    expect(await preparePhoto(picture('image/png'))).toEqual({
      error: m.account_photo_pick_too_small(),
    });
    expect(canvasSizes).toEqual([]);
  });

  it('keeps a picture of at most 2048 px as it is', async () => {
    stubImageLoading({ width: 2048, height: 1536 });
    const file = picture('image/jpeg');

    expect(await preparePhoto(file)).toEqual({ file });
    expect(canvasSizes).toEqual([]);
  });

  it('brings a larger picture down to 2048 px on its longest side', async () => {
    stubImageLoading({ width: 3024, height: 4032 });

    const prepared = await preparePhoto(picture('image/jpeg'));

    expect(canvasSizes).toEqual([[1536, 2048]]);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1536, 2048);
    expect(prepared.file?.type).toBe('image/png');
  });
});
