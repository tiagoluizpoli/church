import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import type { MemberRangeBounds } from '@/shared/billing/member-range-text.types';

/** A count of members, as Módulos shows it. */
export const formatCount = (count: number) =>
  new Intl.NumberFormat(getLocale()).format(count);

/** A Member Range in words, as Módulos shows it: "faixa de 151 a 500 membros". */
export function rangeText({ from, upTo }: MemberRangeBounds): string {
  if (upTo === null) {
    return m.church_modules_range_last({ above: formatCount(from - 1) });
  }
  return from === 0
    ? m.church_modules_range_first({ upTo: formatCount(upTo) })
    : m.church_modules_range_between({
        from: formatCount(from),
        upTo: formatCount(upTo),
      });
}

/** A Member Range's bounds alone, for a label that already says "Faixa": "151 a 500 membros". */
export function rangeValue({ from, upTo }: MemberRangeBounds): string {
  if (upTo === null) {
    return m.church_modules_range_value_last({ above: formatCount(from - 1) });
  }
  return from === 0
    ? m.church_modules_range_value_first({ upTo: formatCount(upTo) })
    : m.church_modules_range_value_between({
        from: formatCount(from),
        upTo: formatCount(upTo),
      });
}
