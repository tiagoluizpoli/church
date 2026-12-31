import { useEffect, useState } from 'react';

/** Tailwind's `md` breakpoint, where the app switches from phone to desktop layouts. */
export const MD_MEDIA_QUERY = '(min-width: 48rem)';

/** Tailwind's `lg` breakpoint, for the layout choices JS makes alongside `lg:` classes. */
export const LG_MEDIA_QUERY = '(min-width: 64rem)';

/** Tailwind's `xl` breakpoint, for the layout choices JS makes alongside `xl:` classes. */
export const XL_MEDIA_QUERY = '(min-width: 80rem)';

/** A finger rather than a mouse, whatever the width. */
export const TOUCH_MEDIA_QUERY = '(pointer: coarse)';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () => window.matchMedia(query).matches,
  );

  useEffect(() => {
    const mediaQueryList = window.matchMedia(query);

    function handleChange(event: MediaQueryListEvent) {
      setMatches(event.matches);
    }

    setMatches(mediaQueryList.matches);
    mediaQueryList.addEventListener('change', handleChange);
    return () => mediaQueryList.removeEventListener('change', handleChange);
  }, [query]);

  return matches;
}
