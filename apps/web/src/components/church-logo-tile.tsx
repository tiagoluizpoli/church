import { m } from '@church/i18n/messages';
import { cn } from '@/lib/utils';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

/**
 * THE framing rule, in one place. `false` (the trial): the frame follows the
 * logo's own shape, 1:1 to 4:3 by its natural aspect. `true`: every logo sits in
 * a fixed 4:3 frame, cover-cropped.
 */
const FIXED_4_3_FRAME = false;

interface ChurchLogoTileProps {
  name: string;
  logoUrl: string | null;
  /** `collapsed`: the 64 px sidebar; `lobby`: the church choice cards; `opening`: the switch screen; `card`: the settings logo card. */
  size:
    | 'chip'
    | 'trigger'
    | 'desktop'
    | 'mobile'
    | 'collapsed'
    | 'lobby'
    | 'opening'
    | 'card';
  className?: string;
  /** Hidden from assistive tech when the name is already said beside it. */
  decorative?: boolean;
}

/** Fixed height per size, with the width bounds 1:1 (min) to 4:3 (max) of it. */
const SIZES = {
  chip: { height: 'h-7', width: 'w-7', text: 'text-xs' },
  trigger: { height: 'h-8', width: 'min-w-8 max-w-[2.67rem]', text: 'text-xs' },
  desktop: {
    height: 'h-10',
    width: 'min-w-10 max-w-[3.33rem]',
    text: 'text-sm',
  },
  mobile: { height: 'h-9', width: 'min-w-9 max-w-[3rem]', text: 'text-sm' },
  collapsed: { height: 'h-9', width: 'min-w-9 max-w-[3rem]', text: 'text-sm' },
  lobby: { height: 'h-14', width: 'min-w-14 max-w-[4.67rem]', text: 'text-lg' },
  opening: { height: 'h-24', width: 'min-w-24 max-w-32', text: 'text-3xl' },
  card: { height: 'h-32', width: 'min-w-32 max-w-[10.67rem]', text: 'text-sm' },
} as const;

/**
 * A Church's logo as itself: no tile, border or padding, rounded corners, and
 * cover-fit so a logo outside 1:1..4:3 is trimmed, never letterboxed. A Church
 * without one shows its initials on a neutral surface.
 */
export function ChurchLogoTile({
  name,
  logoUrl,
  size,
  className,
  decorative = false,
}: ChurchLogoTileProps) {
  const { height, width, text } = SIZES[size];
  const frame = cn(
    'radius-control inline-flex shrink-0 overflow-hidden',
    height,
    FIXED_4_3_FRAME ? 'aspect-[4/3]' : null,
    className,
  );
  if (!logoUrl) {
    return (
      <span
        data-testid="church-logo-tile"
        {...(decorative
          ? { 'aria-hidden': true }
          : {
              role: 'img',
              'aria-label': name || m.church_settings_logo_alt(),
            })}
        className={cn(
          frame,
          'aspect-square items-center justify-center bg-primary/12 font-semibold text-primary',
          text,
        )}
      >
        {formatVolunteerInitials({ volunteerName: name })}
      </span>
    );
  }
  // The chip frames any logo shape in one small white square, whole.
  if (size === 'chip') {
    return (
      <span
        data-testid="church-logo-tile"
        className={cn(
          frame,
          'w-7 items-center justify-center bg-white ring-1 ring-foreground/10',
        )}
      >
        <img
          src={logoUrl}
          alt={decorative ? '' : name}
          className="size-full object-contain p-0.5"
        />
      </span>
    );
  }
  return (
    <span data-testid="church-logo-tile" className={frame}>
      <img
        src={logoUrl}
        // The Church's name: the collapsed sidebar shows no name beside it.
        alt={decorative ? '' : name}
        className={cn(
          'h-full object-cover',
          FIXED_4_3_FRAME ? 'size-full' : cn('w-auto', width),
        )}
      />
    </span>
  );
}
