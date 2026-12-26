/** A time block's place: a Church Address, free text, or nothing (both empty). */
export interface TimeBlockPlace {
  place: string;
  placeAddressId: string | null;
}

export interface TimeBlockPlacePickerProps extends TimeBlockPlace {
  id: string;
  /** `template-time-block` or `event-block`: prefixes the test ids. */
  testIdPrefix: string;
  label: string;
  placeholder: string;
  disabled?: boolean;
  onChange: (value: TimeBlockPlace) => void;
}
