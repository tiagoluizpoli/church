import type { READY_CALLBACK } from './google-maps';

export interface PickedPlace {
  placeId: string;
  street: string;
  number: string;
  bairro: string;
  city: string;
  uf: string;
  cep: string;
  latitude: number | null;
  longitude: number | null;
}

export interface LatLng {
  latitude: number;
  longitude: number;
}

// Minimal view of the Maps JavaScript API (Places API New, Advanced Markers);
// it ships no bundled types and one dialog needs little of it.
export interface GoogleLatLng {
  lat: () => number;
  lng: () => number;
}

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export interface PlaceAddressComponent {
  longText: string | null;
  shortText: string | null;
  types: string[];
}

/** A Places (New) `Place` after `fetchFields`; only the fields read here. */
export interface GooglePlace {
  id?: string | null;
  addressComponents?: PlaceAddressComponent[] | null;
  location?: GoogleLatLng | null;
}

export interface FetchFieldsRequest {
  fields: string[];
}

export interface FetchablePlace extends GooglePlace {
  fetchFields: (request: FetchFieldsRequest) => Promise<unknown>;
}

export interface FormattableText {
  text: string;
}

export interface PlacePrediction {
  placeId: string;
  text: FormattableText;
  mainText: FormattableText | null;
  secondaryText: FormattableText | null;
  toPlace: () => FetchablePlace;
}

export interface AutocompleteSuggestionResult {
  placePrediction: PlacePrediction | null;
}

export interface FetchSuggestionsRequest {
  input: string;
  sessionToken: object;
  includedRegionCodes: string[];
  language: string;
  region: string;
}

export interface MapInstance {
  setCenter: (position: LatLngLiteral) => void;
}

export interface AdvancedMarker {
  map: MapInstance | null;
  position: GoogleLatLng | LatLngLiteral | null;
  // named-parameters-ignore: Google Maps JavaScript API signature, not ours
  addListener: (event: string, handler: () => void) => void;
}

export interface GoogleMapsApi {
  maps: {
    importLibrary: (name: string) => Promise<unknown>;
  };
}

export interface PlacesLibrary {
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (
      request: FetchSuggestionsRequest,
    ) => Promise<{ suggestions: AutocompleteSuggestionResult[] }>;
  };
  AutocompleteSessionToken: new () => object;
}

export interface MapsLibrary {
  // named-parameters-ignore: Google Maps JavaScript API signature, not ours
  Map: new (
    element: HTMLElement,
    options: object,
  ) => MapInstance;
}

export interface MarkerLibrary {
  AdvancedMarkerElement: new (options: object) => AdvancedMarker;
}

export interface WindowWithGoogle {
  google: GoogleMapsApi;
  [READY_CALLBACK]?: () => void;
}

export interface ImportInput {
  name: 'places' | 'maps' | 'marker';
}

export interface ComponentInput {
  place: GooglePlace;
  type: string;
  short?: boolean;
}

/** One Google suggestion for what the admin typed. */
export interface PlaceSuggestion {
  placeId: string;
  /** The street or place, the line the admin recognises. */
  main: string;
  /** Bairro, city and state, shown muted. */
  secondary: string;
}

export interface PlaceSearch {
  /** Brazil-only suggestions for the typed text (Places API New); rejects when Google cannot answer. */
  suggest: (input: string) => Promise<PlaceSuggestion[]>;
  /** The address fields of a suggestion from the latest `suggest`; ends the billing session. */
  pick: (suggestion: PlaceSuggestion) => Promise<PickedPlace | null>;
}

export interface PinMap {
  setPin: (pin: LatLng | null) => void;
  destroy: () => void;
}

export interface MountPinMapInput {
  element: HTMLElement;
  pin: LatLng | null;
  /** The admin dragged the pin to here. */
  onDrag: (pin: LatLng) => void;
  onError: () => void;
}

export interface ReadPositionInput {
  position: AdvancedMarker['position'];
}
