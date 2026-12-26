import { createHash } from 'node:crypto';
import {
  churchLogoKey,
  LOGO_CACHE_CONTROL,
  LOGO_CONTENT_TYPE,
  LOGO_MAX_LONGEST_SIDE,
  logoDimensionRefusal,
} from '../domain/church-logo';
import type { StoreChurchLogoInput } from '../domain/contracts/application/church-logo-pipeline';
import type { ImageRules } from '../domain/contracts/application/image-pipeline';
import {
  LogoBadAspectRatioError,
  LogoTooLargeError,
  LogoTooSmallError,
  LogoUnsupportedTypeError,
} from '../domain/errors/church-logo';
import { normaliseImage } from './image-pipeline';

/** One ≤512 px PNG without metadata, from square to 4:3 (#977). */
const LOGO_RULES: ImageRules = {
  refuseSides(sides) {
    const refusal = logoDimensionRefusal(sides);
    if (refusal === 'LOGO_TOO_SMALL') return new LogoTooSmallError();
    if (refusal === 'LOGO_BAD_ASPECT_RATIO') {
      return new LogoBadAspectRatioError();
    }
    return null;
  },
  maxLongestSide: LOGO_MAX_LONGEST_SIDE,
  format: 'png',
  tooLarge: () => new LogoTooLargeError(),
  unsupportedType: () => new LogoUnsupportedTypeError(),
};

/** Normalises the upload and stores it under its content-hashed key; returns the key. */
export async function storeChurchLogo({
  objectStorage,
  churchId,
  bytes,
}: StoreChurchLogoInput): Promise<string> {
  const png = await normaliseImage({ bytes, rules: LOGO_RULES });
  const sha256 = createHash('sha256').update(png).digest('hex');
  const key = churchLogoKey({ churchId, sha256 });
  // Same bytes, same key: re-putting it stores identical content, never a new object.
  await objectStorage.put({
    key,
    body: png,
    contentType: LOGO_CONTENT_TYPE,
    cacheControl: LOGO_CACHE_CONTROL,
  });
  return key;
}
