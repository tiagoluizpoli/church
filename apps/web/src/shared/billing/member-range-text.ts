import {
  formatMemberCount,
  type MemberRangeBounds,
  memberRangeText,
} from '@church/domain-rules/billing-wording';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';

/** A count of members, as Módulos shows it. */
export const formatCount = (count: number) =>
  formatMemberCount({ count, locale: getLocale() });

/** A Member Range in words, as Módulos shows it: "faixa de 151 a 500 membros". */
export function rangeText(range: MemberRangeBounds): string {
  return memberRangeText({
    range,
    locale: getLocale(),
    wording: {
      first: (words) => m.church_modules_range_first(words),
      between: (words) => m.church_modules_range_between(words),
      last: (words) => m.church_modules_range_last(words),
    },
  });
}

/** A Member Range's bounds alone, for a label that already says "Faixa": "151 a 500 membros". */
export function rangeValue(range: MemberRangeBounds): string {
  return memberRangeText({
    range,
    locale: getLocale(),
    wording: {
      first: (words) => m.church_modules_range_value_first(words),
      between: (words) => m.church_modules_range_value_between(words),
      last: (words) => m.church_modules_range_value_last(words),
    },
  });
}

/** A Member Range under a "Membros" heading: "151 a 500". */
export function rangeBounds(range: MemberRangeBounds): string {
  return memberRangeText({
    range,
    locale: getLocale(),
    wording: {
      first: (words) => m.church_modules_prices_range_first(words),
      between: (words) => m.church_modules_prices_range_between(words),
      last: (words) => m.church_modules_prices_range_last(words),
    },
  });
}
