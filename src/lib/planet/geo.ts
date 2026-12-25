import type { Category, LatLon, Mode, Place } from "./types";
import { distance, type Route } from "./schedule";

/*
 * All three services are free, keyless and run on OpenStreetMap data:
 * Photon for search, Overpass for "what's around here", OSRM for routes.
 * They are community-run, so requests are debounced, cached and kept small.
 */
const PHOTON = "https://photon.komoot.io/api/";
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const OSRM: Record<Mode, string> = {
  walk: "https://routing.openstreetmap.de/routed-foot/route/v1/foot",
  bike: "https://routing.openstreetmap.de/routed-bike/route/v1/bike",
  drive: "https://routing.openstreetmap.de/routed-car/route/v1/driving",
};

type Tags = Record<string, string | undefined>;

const BY_VALUE: Record<string, Category> = {
  restaurant: "food",
  fast_food: "food",
  food_court: "food",
  ice_cream: "food",
  bakery: "food",
  cafe: "coffee",
  coffee: "coffee",
  bar: "bar",
  pub: "bar",
  biergarten: "bar",
  nightclub: "bar",
  museum: "museum",
  gallery: "museum",
  arts_centre: "museum",
  theatre: "museum",
  park: "park",
  garden: "park",
  nature_reserve: "park",
  beach: "park",
  hotel: "stay",
  hostel: "stay",
  guest_house: "stay",
  motel: "stay",
  apartment: "stay",
  attraction: "sight",
  viewpoint: "sight",
  artwork: "sight",
  place_of_worship: "sight",
  theme_park: "sight",
  zoo: "sight",
  aquarium: "sight",
  marketplace: "shop",
  station: "transit",
  stop: "transit",
  aerodrome: "transit",
  ferry_terminal: "transit",
};

const BY_KEY: Record<string, Category> = {
  shop: "shop",
  historic: "sight",
  tourism: "sight",
  railway: "transit",
  aeroway: "transit",
  natural: "park",
};

export function categoryOf(key?: string, value?: string): Category {
  return BY_VALUE[value ?? ""] ?? BY_KEY[key ?? ""] ?? "place";
}

/** Only http(s) links: these come from data anyone can edit. */
function safeUrl(url?: string): string | undefined {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: Tags & { type?: string; extent?: [number, number, number, number] };
};

export type SearchResult = Place & { id: string; zoom: number };

const ZOOM: Record<string, number> = {
  country: 5,
  state: 7.5,
  county: 9,
  city: 12,
  district: 13.5,
  other: 10,
};

/** Metres. Wide enough for a day trip out of town. */
const LOCAL = 400_000;

function unique(parts: (string | undefined)[]): string {
  return [...new Set(parts.filter(Boolean))].join(", ");
}

export async function searchPlaces(
  query: string,
  options: { near?: LatLon; regions?: boolean; signal?: AbortSignal },
): Promise<SearchResult[]> {
  const params = new URLSearchParams({ q: query, limit: "6" });
  const lang = navigator.language.slice(0, 2);
  params.set("lang", ["de", "fr"].includes(lang) ? lang : "en");
  if (options.near) {
    params.set("lat", options.near.lat.toFixed(3));
    params.set("lon", options.near.lon.toFixed(3));
    params.set("zoom", "11");
  }
  if (options.regions) {
    for (const layer of ["city", "county", "state", "country", "other"]) {
      params.append("layer", layer);
    }
  }
  const response = await fetch(`${PHOTON}?${params}`, { signal: options.signal });
  if (!response.ok) throw new Error(`Search failed (${response.status})`);
  const data = (await response.json()) as { features: PhotonFeature[] };
  const seen = new Set<string>();
  const results: SearchResult[] = [];
  for (const { properties: p, geometry } of data.features) {
    const street = p.street ? [p.housenumber, p.street].filter(Boolean).join(" ") : "";
    const name = p.name ?? street;
    if (!name) continue;
    const parts = options.regions
      ? [p.state, p.country]
      : [street, p.district ?? p.locality, p.city, p.city ? undefined : p.country];
    const address = unique(parts.filter((part) => part !== name));
    const key = `${name}|${address}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      id: `${p.osm_type}${p.osm_id}`,
      name,
      address: address || undefined,
      category: categoryOf(p.osm_key, p.osm_value),
      lon: geometry.coordinates[0],
      lat: geometry.coordinates[1],
      zoom: ZOOM[p.type ?? ""] ?? 15,
    });
  }
  // The service ranks by name first, so a trip to Tokyo can turn up Marrakesh.
  const { near } = options;
  const local = near ? results.filter((place) => distance(near, place) < LOCAL) : [];
  return local.length > 0 ? local : results;
}

export const NEARBY = [
  { id: "food", label: "Food", match: ['"amenity"~"^(restaurant|fast_food|food_court)$"'] },
  { id: "coffee", label: "Coffee", match: ['"amenity"="cafe"', '"shop"="coffee"'] },
  { id: "bar", label: "Bars", match: ['"amenity"~"^(bar|pub|biergarten)$"'] },
  {
    id: "sight",
    label: "Sights",
    match: [
      '"tourism"~"^(attraction|viewpoint|museum|gallery|zoo|aquarium|theme_park)$"',
      '"historic"~"^(monument|castle|ruins)$"',
    ],
  },
  {
    id: "park",
    label: "Parks",
    match: ['"leisure"~"^(park|garden|nature_reserve)$"', '"natural"="beach"'],
  },
  {
    id: "shop",
    label: "Shops",
    match: [
      '"shop"~"^(books|clothes|department_store|gift|mall|music|design|antiques)$"',
      '"amenity"="marketplace"',
    ],
  },
  { id: "stay", label: "Stays", match: ['"tourism"~"^(hotel|hostel|guest_house)$"'] },
] as const satisfies readonly { id: Category; label: string; match: string[] }[];

export type NearbyId = (typeof NEARBY)[number]["id"];

/** [west, south, east, north] */
export type Bounds = [number, number, number, number];

type OverpassElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: LatLon;
  tags: Tags;
};

/** Well-documented places tend to be the ones worth visiting. */
function prominence(tags: Tags): number {
  return (
    (tags.wikidata || tags.wikipedia ? 20 : 0) +
    (tags.website || tags["contact:website"] ? 5 : 0) +
    (tags.opening_hours ? 4 : 0) +
    Object.keys(tags).length / 4
  );
}

const nearbyCache = new Map<string, SearchResult[]>();

export async function findNearby(
  category: NearbyId,
  bounds: Bounds,
  signal: AbortSignal,
): Promise<SearchResult[]> {
  // The map can count past 180° when it's turned a long way. Overpass can't, but
  // it does accept a west greater than the east for a box across the date line.
  const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
  const [west, south, east, north] = [
    wrap(bounds[0]), bounds[1], wrap(bounds[2]), bounds[3],
  ].map((value) => value.toFixed(3));
  const box = `(${south},${west},${north},${east})`;
  const key = category + box;
  const cached = nearbyCache.get(key);
  if (cached) return cached;

  const match = NEARBY.find((entry) => entry.id === category)?.match ?? [];
  const query = `[out:json][timeout:15];(${match
    .map((filter) => `nwr[${filter}]["name"]${box};`)
    .join("")});out center tags 400;`;

  let failure: unknown;
  for (const url of OVERPASS) {
    try {
      const response = await fetch(url, {
        method: "POST",
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (!response.ok) throw new Error(`Nearby failed (${response.status})`);
      const data = (await response.json()) as { elements: OverpassElement[] };
      const results = data.elements
        .sort((a, b) => prominence(b.tags) - prominence(a.tags))
        .flatMap(({ type, id, lat, lon, center, tags }): SearchResult[] => {
          const point = center ?? (lat !== undefined && lon !== undefined ? { lat, lon } : null);
          if (!point) return [];
          const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ");
          return [
            {
              id: `${type}${id}`,
              name: tags["name:en"] ?? tags.name ?? "",
              address: street || undefined,
              category: BY_VALUE[tags.tourism ?? ""] ?? category,
              website: safeUrl(tags.website ?? tags["contact:website"]),
              hours: tags.opening_hours,
              lat: point.lat,
              lon: point.lon,
              zoom: 15,
            },
          ];
        })
        .slice(0, 40);
      nearbyCache.set(key, results);
      return results;
    } catch (error) {
      if (signal.aborted) throw error;
      failure = error;
    }
  }
  throw failure;
}

export async function fetchRoute(from: LatLon, to: LatLon, mode: Mode): Promise<Route | null> {
  const response = await fetch(
    `${OSRM[mode]}/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`,
    { signal: AbortSignal.timeout(12_000) },
  );
  // OSRM answers 400 when there is simply no way through, such as over an ocean.
  if (!response.ok && response.status !== 400) {
    throw new Error(`Routing failed (${response.status})`);
  }
  const data = (await response.json()) as {
    routes?: { duration: number; distance: number; geometry: { coordinates: [number, number][] } }[];
  };
  const route = data.routes?.[0];
  if (!route) return null;
  return {
    duration: route.duration / 60,
    distance: route.distance,
    path: route.geometry.coordinates,
  };
}
