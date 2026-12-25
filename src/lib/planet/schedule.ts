import type { Day, LatLon, Mode, Stop } from "./types";

export function distance(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Metres per minute, and how much longer real streets are than a straight line. */
const SPEED: Record<Mode, number> = { walk: 80, bike: 250, drive: 500 };
const DETOUR = 1.3;

export type Leg = {
  key: string;
  from: LatLon;
  to: LatLon;
  mode: Mode;
  /** Minutes. */
  duration: number;
  /** Metres. */
  distance: number;
  /** [lon, lat] pairs. */
  path: [number, number][];
  /** False while the real route is loading or when none was found. */
  routed: boolean;
};

export type Route = Pick<Leg, "duration" | "distance" | "path">;

export function autoMode(from: LatLon, to: LatLon): Mode {
  return distance(from, to) <= 2000 ? "walk" : "drive";
}

export function legKey(from: LatLon, to: LatLon, mode: Mode): string {
  const point = (p: LatLon) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`;
  return `${mode}:${point(from)};${point(to)}`;
}

/** Travel to each located stop from the located stop before it, by stop id. */
export function dayLegs(
  day: Day,
  routes: ReadonlyMap<string, Route | null>,
): Map<string, Leg> {
  const legs = new Map<string, Leg>();
  let from: LatLon | null = null;
  for (const stop of day.stops) {
    if (!stop.place) continue;
    const to = stop.place;
    if (from) {
      const mode = stop.mode ?? autoMode(from, to);
      const key = legKey(from, to, mode);
      const route = routes.get(key);
      const meters = distance(from, to) * DETOUR;
      legs.set(stop.id, {
        key,
        from,
        to,
        mode,
        duration: route?.duration ?? meters / SPEED[mode],
        distance: route?.distance ?? meters,
        path: route?.path ?? [
          [from.lon, from.lat],
          [to.lon, to.lat],
        ],
        routed: Boolean(route),
      });
    }
    from = to;
  }
  return legs;
}

/** Assumed stay when a stop has no duration. Only used for estimated times. */
export const DEFAULT_STAY = 60;

export type Slot = {
  time?: number;
  /** True when we worked the time out rather than you setting it. */
  estimated: boolean;
  /** Minutes you'd be late for the time you set, given the stops before it. */
  late: number;
};

export function daySchedule(
  day: Day,
  legs: ReadonlyMap<string, Leg>,
): Map<string, Slot> {
  const slots = new Map<string, Slot>();
  // `expected` assumes a default stay; `earliest` only counts what you've set,
  // so a warning never comes from a guess about how long you'll stay.
  let expected: number | null = null;
  let earliest: number | null = null;
  for (const stop of day.stops) {
    const travel = legs.get(stop.id)?.duration ?? 0;
    const arrival: number | null = expected === null ? null : expected + travel;
    const soonest: number | null = earliest === null ? null : earliest + travel;
    let start: number | null;
    if (stop.time !== undefined) {
      start = stop.time;
      const late = soonest === null ? 0 : Math.round(soonest - stop.time);
      slots.set(stop.id, { time: start, estimated: false, late: Math.max(0, late) });
      earliest = start + (stop.duration ?? 0);
    } else {
      start = arrival === null ? null : Math.ceil(arrival / 5) * 5;
      slots.set(stop.id, { time: start ?? undefined, estimated: true, late: 0 });
      earliest = soonest === null ? null : soonest + (stop.duration ?? 0);
    }
    expected = start === null ? null : start + (stop.duration ?? DEFAULT_STAY);
  }
  return slots;
}

/** Whether reordering this day could shorten it without moving a set time. */
export function canOptimize(day: Day): boolean {
  return (
    day.stops.filter((stop) => stop.place).length >= 4 &&
    day.stops.every((stop) => stop.time === undefined)
  );
}

/**
 * Shortens the day by reordering located stops (2-opt on straight-line
 * distance). The first stop stays put, as do stops without a location.
 */
export function optimizeStops(stops: Stop[]): Stop[] {
  const located = stops.filter((stop) => stop.place);
  const at = (stop: Stop) => stop.place as LatLon;
  let route = located;
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < route.length - 1; i++) {
      for (let j = i + 1; j < route.length; j++) {
        const before =
          distance(at(route[i - 1]), at(route[i])) +
          (j + 1 < route.length ? distance(at(route[j]), at(route[j + 1])) : 0);
        const after =
          distance(at(route[i - 1]), at(route[j])) +
          (j + 1 < route.length ? distance(at(route[i]), at(route[j + 1])) : 0);
        if (after < before - 1) {
          route = [
            ...route.slice(0, i),
            ...route.slice(i, j + 1).reverse(),
            ...route.slice(j + 1),
          ];
          improved = true;
        }
      }
    }
  }
  let next = 0;
  return stops.map((stop) => (stop.place ? route[next++] : stop));
}
