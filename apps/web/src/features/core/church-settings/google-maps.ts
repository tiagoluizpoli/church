import { env } from '@church/env/web';
import type {
  ComponentInput,
  GoogleLatLng,
  GoogleMapsApi,
  GooglePlace,
  ImportInput,
  LatLng,
  LatLngLiteral,
  MapsLibrary,
  MarkerLibrary,
  MountPinMapInput,
  PickedPlace,
  PinMap,
  PlacePrediction,
  PlaceSearch,
  PlacesLibrary,
  ReadPositionInput,
  WindowWithGoogle,
} from './google-maps.types';

/** The Google widgets live behind this module; component tests fake it whole (the widgets never run there). */

/** No browser key for the environment: the search and the map are not offered. */
export function isMapsEnabled(): boolean {
  return Boolean(env.VITE_GOOGLE_MAPS_BROWSER_KEY);
}

export const READY_CALLBACK = '__churchMapsReady';
/** Advanced Markers need a Map ID; only development falls back to Google's shared demo one. */
const MAP_ID =
  env.VITE_GOOGLE_MAPS_MAP_ID ??
  (import.meta.env.DEV ? 'DEMO_MAP_ID' : undefined);

let loading: Promise<GoogleMapsApi> | undefined;

function loadApi(): Promise<GoogleMapsApi> {
  loading ??= new Promise<GoogleMapsApi>((resolve, reject) => {
    const global = window as unknown as WindowWithGoogle;
    const script = document.createElement('script');
    const key = encodeURIComponent(env.VITE_GOOGLE_MAPS_BROWSER_KEY ?? '');
    global[READY_CALLBACK] = () => resolve(global.google);
    script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&loading=async&callback=${READY_CALLBACK}&language=pt-BR&region=BR`;
    script.async = true;
    script.onerror = () => {
      loading = undefined;
      reject(new Error('Google Maps failed to load'));
    };
    document.head.append(script);
  });
  return loading;
}

async function importLibrary<T>({ name }: ImportInput): Promise<T> {
  const google = await loadApi();
  return (await google.maps.importLibrary(name)) as T;
}

function component({ place, type, short = false }: ComponentInput) {
  const found = place.addressComponents?.find((item) =>
    item.types.includes(type),
  );
  return (short ? found?.shortText : found?.longText) ?? '';
}

/** Reads only the Essentials fields requested below; never the place's display name. */
export function toPickedPlace(place: GooglePlace): PickedPlace | null {
  if (!place.id) return null;
  const { location } = place;
  return {
    placeId: place.id,
    street: component({ place, type: 'route' }),
    number: component({ place, type: 'street_number' }),
    bairro:
      component({ place, type: 'sublocality_level_1' }) ||
      component({ place, type: 'sublocality' }) ||
      component({ place, type: 'neighborhood' }),
    city:
      component({ place, type: 'administrative_area_level_2' }) ||
      component({ place, type: 'locality' }),
    uf: component({ place, type: 'administrative_area_level_1', short: true }),
    cep: component({ place, type: 'postal_code' }).replace(/\D/g, ''),
    latitude: location ? location.lat() : null,
    longitude: location ? location.lng() : null,
  };
}

// Essentials fields only: no display name, ratings, photos or hours.
const PLACE_FIELDS = ['id', 'addressComponents', 'location'];

/** Google's place search behind the dialog's own search field; one session token per search-and-pick. */
export function createPlaceSearch(): PlaceSearch {
  let token: object | undefined;
  let predictions = new Map<string, PlacePrediction>();
  return {
    suggest: async (input) => {
      const { AutocompleteSuggestion, AutocompleteSessionToken } =
        await importLibrary<PlacesLibrary>({ name: 'places' });
      token ??= new AutocompleteSessionToken();
      const { suggestions } =
        await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input,
          sessionToken: token,
          includedRegionCodes: ['br'],
          language: 'pt-BR',
          region: 'br',
        });
      predictions = new Map();
      return suggestions.flatMap(({ placePrediction: prediction }) => {
        if (!prediction) return [];
        predictions.set(prediction.placeId, prediction);
        return [
          {
            placeId: prediction.placeId,
            main: prediction.mainText?.text ?? prediction.text.text,
            secondary: prediction.secondaryText?.text ?? '',
          },
        ];
      });
    },
    pick: async ({ placeId }) => {
      const prediction = predictions.get(placeId);
      if (!prediction) return null;
      const place = prediction.toPlace();
      await place.fetchFields({ fields: PLACE_FIELDS });
      token = undefined;
      return toPickedPlace(place);
    },
  };
}

const BRAZIL_CENTER = { lat: -14.235, lng: -51.925 };
const PIN_ZOOM = 17;
const COUNTRY_ZOOM = 4;

function readPosition({ position }: ReadPositionInput): LatLng | null {
  if (!position) return null;
  return typeof position.lat === 'function'
    ? {
        latitude: (position as GoogleLatLng).lat(),
        longitude: (position as GoogleLatLng).lng(),
      }
    : {
        latitude: (position as LatLngLiteral).lat,
        longitude: (position as LatLngLiteral).lng,
      };
}

/** A map with one draggable pin (Advanced Marker). */
export function mountPinMap({
  element,
  pin,
  onDrag,
  onError,
}: MountPinMapInput): PinMap {
  let active = true;
  let apply: (pin: LatLng | null) => void = () => undefined;
  let latest = pin;
  Promise.all([
    importLibrary<MapsLibrary>({ name: 'maps' }),
    importLibrary<MarkerLibrary>({ name: 'marker' }),
  ])
    .then(([{ Map: GoogleMap }, { AdvancedMarkerElement }]) => {
      if (!active) return;
      const map = new GoogleMap(element, {
        center: pin ? { lat: pin.latitude, lng: pin.longitude } : BRAZIL_CENTER,
        zoom: pin ? PIN_ZOOM : COUNTRY_ZOOM,
        mapId: MAP_ID,
        streetViewControl: false,
        mapTypeControl: false,
      });
      const marker = new AdvancedMarkerElement({ gmpDraggable: true });
      marker.addListener('dragend', () => {
        const at = readPosition({ position: marker.position });
        if (at) onDrag(at);
      });
      apply = (next) => {
        marker.map = next ? map : null;
        if (!next) return;
        const at = { lat: next.latitude, lng: next.longitude };
        marker.position = at;
        map.setCenter(at);
      };
      apply(latest);
    })
    .catch(() => {
      if (active) onError();
    });
  return {
    setPin: (next) => {
      latest = next;
      apply(next);
    },
    destroy: () => {
      active = false;
    },
  };
}
