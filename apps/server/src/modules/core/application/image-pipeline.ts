import sharp from 'sharp';
import { detectLogoFormat } from '../domain/church-logo';
import type { NormaliseImageInput } from '../domain/contracts/application/image-pipeline';

const PIXEL_LIMIT = 'pixel limit';

/**
 * Decodes (sharp's pixel limit on, or the rules' own), checks the rules and returns one image no
 * larger than `maxLongestSide`, in `format`, without metadata. The Church
 * logo's pipeline (#977), shared with the Account photo (spec #1773).
 */
export async function normaliseImage({
  bytes,
  rules,
}: NormaliseImageInput): Promise<Buffer> {
  if (!detectLogoFormat({ bytes })) throw rules.unsupportedType();
  // Undefined is sharp's "not given": the logo keeps sharp's default.
  const input = { limitInputPixels: rules.maxInputPixels };
  let width: number;
  let height: number;
  try {
    // As shown: a rotated phone photo's stored sides are swapped.
    ({ width, height } = (await sharp(bytes, input).metadata()).autoOrient);
  } catch (error) {
    if (String(error).includes(PIXEL_LIMIT)) throw rules.tooLarge();
    throw rules.unsupportedType();
  }
  const refusal = rules.refuseSides({ width, height });
  if (refusal) throw refusal;
  try {
    return await sharp(bytes, input)
      .autoOrient()
      .resize({
        width: rules.maxLongestSide,
        height: rules.maxLongestSide,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .toFormat(rules.format)
      .toBuffer();
  } catch (error) {
    if (String(error).includes(PIXEL_LIMIT)) throw rules.tooLarge();
    throw rules.unsupportedType();
  }
}
