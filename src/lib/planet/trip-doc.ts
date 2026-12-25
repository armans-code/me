import type { Category, Day, Mode, Place, Stop, TripDoc } from "./types";

/*
 * A shared trip can be written by anyone who has its link, so nothing about it
 * is trusted: this rebuilds it from known fields, on the server and again in
 * the browser that receives it.
 */
const CATEGORIES: Category[] = [
  "food", "coffee", "bar", "sight", "museum", "park", "shop", "stay", "transit", "place",
];
const MODES: Mode[] = ["walk", "bike", "drive"];
const MAX_DAYS = 100;
const MAX_STOPS = 1000;

export const SHARE_ID = /^[A-Za-z0-9_-]{22}$/;

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function text(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value ? value.slice(0, max) : undefined;
}

function number(value: unknown, min: number, max: number): number | undefined {
  return typeof value === "number" && value >= min && value <= max ? value : undefined;
}

function id(value: unknown): string | null {
  return typeof value === "string" && /^[\w-]{1,40}$/.test(value) ? value : null;
}

function parsePlace(value: unknown): Place | undefined {
  if (!isFields(value)) return undefined;
  const lat = number(value.lat, -90, 90);
  const lon = number(value.lon, -180, 180);
  const name = text(value.name, 300);
  if (lat === undefined || lon === undefined || !name) return undefined;
  const website = text(value.website, 2000);
  return {
    lat,
    lon,
    name,
    address: text(value.address, 500),
    category: CATEGORIES.find((category) => category === value.category) ?? "place",
    website: website && /^https?:\/\//i.test(website) ? website : undefined,
    hours: text(value.hours, 500),
  };
}

function parseStop(value: unknown): Stop | null {
  if (!isFields(value)) return null;
  const stopId = id(value.id);
  const title = text(value.title, 300);
  if (!stopId || !title) return null;
  return {
    id: stopId,
    title,
    time: number(value.time, 0, 1439),
    duration: number(value.duration, 1, 1440),
    place: parsePlace(value.place),
    note: text(value.note, 10_000),
    mode: MODES.find((mode) => mode === value.mode),
  };
}

export function parseTripDoc(value: unknown): TripDoc | null {
  if (!isFields(value) || !Array.isArray(value.days)) return null;
  const name = text(value.name, 300);
  if (!name || value.days.length === 0 || value.days.length > MAX_DAYS) return null;

  const seen = new Set<string>();
  const days: Day[] = [];
  for (const entry of value.days as unknown[]) {
    if (!isFields(entry) || !Array.isArray(entry.stops)) return null;
    const dayId = id(entry.id);
    if (!dayId || seen.has(dayId)) return null;
    seen.add(dayId);
    const stops: Stop[] = [];
    for (const raw of entry.stops as unknown[]) {
      const stop = parseStop(raw);
      if (!stop || seen.has(stop.id)) return null;
      seen.add(stop.id);
      stops.push(stop);
    }
    days.push({ id: dayId, stops });
  }
  if (seen.size > MAX_DAYS + MAX_STOPS) return null;

  const center = isFields(value.center) ? value.center : {};
  const lat = number(center.lat, -90, 90);
  const lon = number(center.lon, -180, 180);
  const zoom = number(center.zoom, 0, 22);
  const startDate = text(value.startDate, 10);
  return {
    name,
    center:
      lat !== undefined && lon !== undefined && zoom !== undefined ? { lat, lon, zoom } : undefined,
    startDate:
      startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && !Number.isNaN(Date.parse(startDate))
        ? startDate
        : undefined,
    days,
  };
}
