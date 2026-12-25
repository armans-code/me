import { useSyncExternalStore } from "react";
import { mergeDays, undoEdit } from "./merge";
import type { Day, Plans, Share, Stop, Trip, TripDoc } from "./types";

const STORAGE_KEY = "planet:v1";
const EMPTY: Plans = { trips: [], activeTripId: null };
const HISTORY_LIMIT = 50;

function read(): Plans {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return Array.isArray(parsed?.trips) ? (parsed as Plans) : EMPTY;
  } catch {
    return EMPTY;
  }
}

export type Edit = { before: Plans; after: Plans };

let state: Plans | null = null;
let past: Edit[] = [];
const listeners = new Set<() => void>();

export function currentPlans(): Plans {
  return (state ??= read());
}

function set(next: Plans) {
  state = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the plan still works until the tab closes.
  }
  listeners.forEach((listener) => listener());
}

function commit(next: Plans) {
  const before = currentPlans();
  if (next === before) return;
  past = [...past.slice(1 - HISTORY_LIMIT), { before, after: next }];
  set(next);
}

function onStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY) return;
  state = read();
  past = [];
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export const onPlansChange = subscribe;

export function usePlans(): Plans {
  return useSyncExternalStore(subscribe, currentPlans, () => EMPTY);
}

export const newId = () => crypto.randomUUID().slice(0, 8);

function replaceTrip(tripId: string, change: (trip: Trip) => Trip) {
  const now = currentPlans();
  set({ ...now, trips: now.trips.map((trip) => (trip.id === tripId ? change(trip) : trip)) });
}

function editTrip(change: (trip: Trip) => Trip) {
  const now = currentPlans();
  const trips = now.trips.map((trip) =>
    trip.id === now.activeTripId ? change(trip) : trip,
  );
  commit({ ...now, trips });
}

function editDays(change: (days: Day[]) => Day[]) {
  editTrip((trip) => ({ ...trip, days: change(trip.days) }));
}

/** Every edit is one undo step and applies to the active trip. */
export const plans = {
  createTrip(name: string, center?: Trip["center"]) {
    const trip: Trip = {
      id: newId(),
      name,
      center,
      days: [{ id: newId(), stops: [] }],
    };
    commit({ trips: [...currentPlans().trips, trip], activeTripId: trip.id });
    return trip;
  },
  /** Switching trips is navigation, so it isn't an undo step. */
  openTrip(id: string) {
    set({ ...currentPlans(), activeTripId: id });
  },
  deleteTrip() {
    const { trips, activeTripId } = currentPlans();
    const rest = trips.filter((trip) => trip.id !== activeTripId);
    commit({ trips: rest, activeTripId: rest.at(-1)?.id ?? null });
  },
  updateTrip(change: Partial<Pick<Trip, "name" | "startDate">>) {
    editTrip((trip) => ({ ...trip, ...change }));
  },
  /** `from` is what `days` was made from, in case a friend's edit landed since. */
  setDays(days: Day[], from: Day[]) {
    editDays((now) => mergeDays(from, days, now));
  },
  addDay() {
    const day: Day = { id: newId(), stops: [] };
    editDays((days) => [...days, day]);
    return day.id;
  },
  deleteDay(id: string) {
    editDays((days) => days.filter((day) => day.id !== id));
  },
  addStop(dayId: string, stop: Omit<Stop, "id">) {
    const added: Stop = { ...stop, id: newId() };
    editDays((days) =>
      days.map((day) =>
        day.id === dayId ? { ...day, stops: [...day.stops, added] } : day,
      ),
    );
    return added.id;
  },
  updateStop(id: string, change: Partial<Omit<Stop, "id">>) {
    editDays((days) =>
      days.map((day) => ({
        ...day,
        stops: day.stops.map((stop) =>
          stop.id === id ? { ...stop, ...change } : stop,
        ),
      })),
    );
  },
  deleteStop(id: string) {
    editDays((days) =>
      days.map((day) => ({
        ...day,
        stops: day.stops.filter((stop) => stop.id !== id),
      })),
    );
  },
  moveStop(id: string, dayId: string) {
    editDays((days) => {
      const stop = days.flatMap((day) => day.stops).find((s) => s.id === id);
      if (!stop) return days;
      return days.map((day) => {
        const stops = day.stops.filter((s) => s.id !== id);
        return { ...day, stops: day.id === dayId ? [...stops, stop] : stops };
      });
    });
  },
  /** Moves a stop one place up or down, crossing into the next day at the ends. */
  nudgeStop(id: string, by: 1 | -1) {
    editDays((days) => nudge(days, id, by));
  },
  lastEdit(): Edit | undefined {
    return past.at(-1);
  },
  /** Takes back one edit, the latest unless told which. Later ones stay. */
  undo(previous: Edit | undefined = past.at(-1)): boolean {
    if (!previous || !past.includes(previous)) return false;
    past = past.filter((edit) => edit !== previous);
    const now = currentPlans();
    set(
      now === previous.after
        ? previous.before
        : undoEdit(previous.before, previous.after, now),
    );
    return true;
  },

  // Sharing isn't an edit, so none of these are undo steps.

  setShare(tripId: string, share: Share | undefined) {
    replaceTrip(tripId, (trip) => ({ ...trip, share }));
  },
  /** Takes in a version of the trip that includes someone else's edits. */
  receive(tripId: string, doc: TripDoc, share: Share) {
    replaceTrip(tripId, (trip) => ({ id: trip.id, ...doc, share }));
  },
  addShared(doc: TripDoc, share: Share) {
    const { trips } = currentPlans();
    const existing = trips.find((trip) => trip.share?.id === share.id);
    if (existing) return plans.openTrip(existing.id);
    const trip: Trip = { id: newId(), ...doc, share };
    set({ trips: [...trips, trip], activeTripId: trip.id });
  },
};

export function nudge(days: Day[], id: string, by: 1 | -1): Day[] {
  const d = days.findIndex((day) => day.stops.some((stop) => stop.id === id));
  if (d < 0) return days;
  const from = days[d].stops.findIndex((stop) => stop.id === id);
  const stop = days[d].stops[from];
  const rest = days[d].stops.filter((s) => s.id !== id);
  const to = from + by;
  if (to >= 0 && to <= rest.length) {
    const stops = [...rest.slice(0, to), stop, ...rest.slice(to)];
    return days.map((day, i) => (i === d ? { ...day, stops } : day));
  }
  const target = d + by;
  if (!days[target]) return days;
  return days.map((day, i) => {
    if (i === d) return { ...day, stops: rest };
    if (i !== target) return day;
    return { ...day, stops: by === 1 ? [stop, ...day.stops] : [...day.stops, stop] };
  });
}
