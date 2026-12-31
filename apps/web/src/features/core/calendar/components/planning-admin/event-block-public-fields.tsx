import { m } from '@church/i18n/messages';
import { PublicSwitchField } from './public-switch-field';
import { TimeBlockPlacePicker } from './time-block-place-picker';
import type { TimeBlockPlace } from './time-block-place-picker.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

export interface EventBlockPublicFieldsProps {
  idPrefix: string;
  isPublic: boolean;
  place: string;
  placeAddressId: string | null;
  /** The block has started: the server refuses a change. */
  locked: boolean;
  onIsPublicChange: (value: boolean) => void;
  onPlaceChange: (value: TimeBlockPlace) => void;
}

/** Público switch and place of one Time block; a ChurchAdmin decision (ADR 0009). */
export function EventBlockPublicFields({
  idPrefix,
  isPublic,
  place,
  placeAddressId,
  locked,
  onIsPublicChange,
  onPlaceChange,
}: EventBlockPublicFieldsProps) {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const changesEvents = access.can({
    permission: 'core:calendar.change',
    record: { churchId },
  });
  if (!changesEvents) return null;
  return (
    <div
      className="grid gap-3 sm:grid-cols-2"
      data-testid="event-block-place-fields"
    >
      <PublicSwitchField
        id={`${idPrefix}-public`}
        testIdPrefix="event-block"
        checked={isPublic}
        disabled={locked}
        onCheckedChange={onIsPublicChange}
      />
      <TimeBlockPlacePicker
        id={`${idPrefix}-place`}
        testIdPrefix="event-block"
        label={m.event_editor_block_place()}
        placeholder={m.event_editor_block_place_placeholder()}
        place={place}
        placeAddressId={placeAddressId}
        disabled={locked}
        onChange={onPlaceChange}
      />
    </div>
  );
}
