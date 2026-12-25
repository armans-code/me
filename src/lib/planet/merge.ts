import type { Day, Plans, Stop, Trip, TripDoc } from "./types";

/** Deep equality that treats a missing field and an undefined one as the same. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) =>
    same(left[key], right[key]),
  );
}

/** Field by field: a field you changed keeps your value, the rest take theirs. */
function mergeFields<T extends object>(base: T, mine: T, theirs: T): T {
  const merged = { ...theirs };
  for (const key of new Set([...Object.keys(base), ...Object.keys(mine)]) as Set<keyof T>) {
    if (!same(mine[key], base[key])) merged[key] = mine[key];
  }
  return merged;
}

/** `keep` in my order if I reordered, otherwise in theirs, with new ids slotted in. */
function mergeOrder(base: string[], mine: string[], theirs: string[], keep: Set<string>): string[] {
  const inBoth = (list: string[], other: string[]) => list.filter((id) => other.includes(id));
  const reordered = !same(inBoth(mine, base), inBoth(base, mine));
  const [lead, other] = reordered ? [mine, theirs] : [theirs, mine];
  const order = lead.filter((id) => keep.has(id));
  other.forEach((id, i) => {
    if (!keep.has(id) || order.includes(id)) return;
    // After the nearest neighbour that made it; at the start if there is none.
    const before = other.slice(0, i).findLast((earlier) => order.includes(earlier));
    order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, id);
  });
  return order;
}

/** Present on both sides, or new on one. Missing from a side means it was deleted. */
function survivors(base: string[], mine: string[], theirs: string[]): Set<string> {
  return new Set(
    [...theirs, ...mine].filter(
      (id) => (mine.includes(id) && theirs.includes(id)) || !base.includes(id),
    ),
  );
}

const ids = (items: { id: string }[]) => items.map((item) => item.id);

export function mergeDays(base: Day[], mine: Day[], theirs: Day[]): Day[] {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;

  const index = (days: Day[]) =>
    new Map(days.flatMap((day) => day.stops.map((stop) => [stop.id, { stop, dayId: day.id }])));
  const [inBase, inMine, inTheirs] = [index(base), index(mine), index(theirs)];

  const keptDays = survivors(ids(base), ids(mine), ids(theirs));
  // Two people can each delete a different last day. A trip always has one.
  if (keptDays.size === 0) keptDays.add(theirs[0].id);
  const dayIds = mergeOrder(ids(base), ids(mine), ids(theirs), keptDays);

  const keptStops = survivors([...inBase.keys()], [...inMine.keys()], [...inTheirs.keys()]);
  const stopsByDay = new Map<string, Map<string, Stop>>(dayIds.map((id) => [id, new Map()]));
  for (const id of keptStops) {
    const [b, m, t] = [inBase.get(id), inMine.get(id), inTheirs.get(id)];
    const stop = b && m && t ? mergeFields(b.stop, m.stop, t.stop) : (t ?? m)?.stop;
    const wanted = (m && m.dayId !== b?.dayId ? m : (t ?? m))?.dayId ?? "";
    // Moved into a day someone else deleted: keep the stop, in the last day.
    const dayId = stopsByDay.has(wanted) ? wanted : dayIds[dayIds.length - 1];
    if (stop) stopsByDay.get(dayId)?.set(id, stop);
  }

  const stopIds = (days: Day[], dayId: string) =>
    ids(days.find((day) => day.id === dayId)?.stops ?? []);
  return dayIds.map((dayId) => {
    const stops = stopsByDay.get(dayId) ?? new Map<string, Stop>();
    const order = mergeOrder(
      stopIds(base, dayId),
      stopIds(mine, dayId),
      stopIds(theirs, dayId),
      new Set(stops.keys()),
    );
    const rest = [...stops.keys()].filter((id) => !order.includes(id));
    return { id: dayId, stops: [...order, ...rest].flatMap((id) => stops.get(id) ?? []) };
  });
}

/**
 * Combines two edits of the same trip. Changes to different things both stick.
 * When both sides changed the same field, mine wins; deletions always win.
 */
export function mergeDocs(base: TripDoc, mine: TripDoc, theirs: TripDoc): TripDoc {
  return {
    ...mergeFields(base, mine, theirs),
    days: mergeDays(base.days, mine.days, theirs.days),
  };
}

export function toDoc({ name, center, startDate, days }: Trip): TripDoc {
  return { name, center, startDate, days };
}

/**
 * Takes one edit (`before` to `after`) back out of `current`, leaving anything
 * that arrived since, such as a friend's changes, where it is.
 */
export function undoEdit(before: Plans, after: Plans, current: Plans): Plans {
  const kept = survivors(ids(after.trips), ids(before.trips), ids(current.trips));
  const find = (plans: Plans, id: string) => plans.trips.find((trip) => trip.id === id);
  const trips = mergeOrder(ids(after.trips), ids(before.trips), ids(current.trips), kept).flatMap(
    (id): Trip[] => {
      const [was, became, now] = [find(before, id), find(after, id), find(current, id)];
      if (was && became && now) {
        return [{ ...now, ...mergeDocs(toDoc(became), toDoc(was), toDoc(now)) }];
      }
      const trip = now ?? was;
      return trip ? [trip] : [];
    },
  );
  const activeTripId = kept.has(before.activeTripId ?? "")
    ? before.activeTripId
    : (trips.at(-1)?.id ?? null);
  return { trips, activeTripId };
}
