const BRAZIL_CALLING_CODE = '55';
const AREA_CODE_DIGITS = 2;
/** `(11) 99999-0000`: the hyphen sits before the last four digits. */
const LINE_TAIL_DIGITS = 4;
/** Area code plus an eight or nine digit line. */
const NATIONAL_LENGTHS = new Set([10, 11]);

/** A Brazilian number as people read it; anything else stays as it was written. */
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  const international = value.trim().startsWith('+');
  const prefixed =
    digits.startsWith(BRAZIL_CALLING_CODE) &&
    (international || digits.length > Math.max(...NATIONAL_LENGTHS));
  if (international && !prefixed) return value;
  const national = prefixed ? digits.slice(BRAZIL_CALLING_CODE.length) : digits;
  if (!NATIONAL_LENGTHS.has(national.length)) return value;
  const rest = national.slice(AREA_CODE_DIGITS);
  const split = rest.length - LINE_TAIL_DIGITS;
  return `(${national.slice(0, AREA_CODE_DIGITS)}) ${rest.slice(0, split)}-${rest.slice(split)}`;
}
