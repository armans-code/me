import { describe, expect, it } from "vitest";
import { mergeDocs, same, undoEdit } from "./merge";
import { parseTripDoc } from "./trip-doc";
import type { Plans, Stop, TripDoc } from "./types";

const stop = (id: string, extra: Partial<Stop> = {}): Stop => ({ id, title: id, ...extra });
const trip = (...days: (string | Stop)[][]): TripDoc => ({
  name: "Trip",
  days: days.map((stops, i) => ({
    id: `d${i + 1}`,
    stops: stops.map((entry) => (typeof entry === "string" ? stop(entry) : entry)),
  })),
});
const shape = (doc: TripDoc) =>
  doc.days.map((day) => `${day.id}:${day.stops.map((s) => s.id).join("")}`).join(" ");
const base = trip(["a", "b", "c"], ["d"]);

describe("two people editing one trip", () => {
  it("keeps edits to different fields of the same stop", () => {
    const mine = trip([stop("a", { time: 600 }), "b", "c"], ["d"]);
    const theirs = trip([stop("a", { note: "Book ahead" }), "b", "c"], ["d"]);
    expect(mergeDocs(base, mine, theirs).days[0].stops[0]).toEqual({
      id: "a", title: "a", time: 600, note: "Book ahead",
    });
  });

  it("keeps mine when both changed the same field, and clears what I cleared", () => {
    const timed = trip([stop("a", { time: 540, note: "x" })]);
    const mine = trip([stop("a", { time: 600 })]);
    const theirs = trip([stop("a", { time: 660, note: "x" })]);
    const merged = mergeDocs(timed, mine, theirs).days[0].stops[0];
    expect(merged.time).toBe(600);
    expect(merged.note).toBeUndefined();
  });

  it("keeps stops both people added, in place", () => {
    const merged = mergeDocs(base, trip(["a", "x", "b", "c"], ["d"]), trip(["a", "b", "c", "y"], ["d"]));
    expect(shape(merged)).toBe("d1:axbcy d2:d");
  });

  it("combines a reorder with an addition, a move and a deletion", () => {
    expect(shape(mergeDocs(base, trip(["c", "a", "b"], ["d"]), trip(["a", "b", "y", "c"], ["d"])))).toBe("d1:caby d2:d");
    expect(shape(mergeDocs(base, trip(["a", "b"], ["d", "c"]), trip(["a", "c"], ["d"])))).toBe("d1:a d2:dc");
  });

  it("never duplicates a stop both people moved, or loses one from a deleted day", () => {
    const three = trip(["a"], ["b"], ["c"]);
    expect(shape(mergeDocs(three, trip([], ["b", "a"], ["c"]), trip([], ["b"], ["c", "a"])))).toBe("d1: d2:ba d3:c");
    const movedIntoTwo = trip([], ["b", "a"], ["c"]);
    const withoutTwo: TripDoc = { ...three, days: [three.days[0], three.days[2]] };
    expect(shape(mergeDocs(three, movedIntoTwo, withoutTwo))).toBe("d1: d3:ca");
  });

  it("always leaves at least one day", () => {
    const only = (i: number): TripDoc => ({ ...base, days: [base.days[i]] });
    expect(mergeDocs(base, only(0), only(1)).days).toHaveLength(1);
  });

  it("settles: merging the result again changes nothing", () => {
    const mine = trip(["c", "a", "x"], ["b", "d"]);
    const theirs = trip(["a", "b", "y", "c"], []);
    const merged = mergeDocs(base, mine, theirs);
    expect(same(mergeDocs(theirs, merged, theirs), merged)).toBe(true);
    expect(same(mergeDocs(base, base, theirs), theirs)).toBe(true);
    expect(same(mergeDocs(base, mine, base), mine)).toBe(true);
  });
});

describe("undo in a shared trip", () => {
  const plans = (doc: TripDoc | null): Plans => ({
    trips: doc ? [{ ...doc, id: "t" }] : [],
    activeTripId: doc ? "t" : null,
  });

  it("takes back my edit and leaves the edit a friend made since", () => {
    const after = trip(["a", "c"], ["d"]);
    const now = trip(["a", "c", "y"], ["d"]);
    const undone = undoEdit(plans(base), plans(after), plans(now));
    expect(shape(undone.trips[0])).toBe("d1:abcy d2:d");
  });

  it("brings back a deleted trip", () => {
    const undone = undoEdit(plans(base), plans(null), plans(null));
    expect(undone).toEqual(plans(base));
  });
});

describe("trips from other people", () => {
  it("survives a round trip through JSON", () => {
    const doc = trip([stop("a", { time: 600, place: { name: "A", lat: 1, lon: 2, category: "food" } })]);
    expect(same(parseTripDoc(JSON.parse(JSON.stringify(doc))), doc)).toBe(true);
  });

  it("drops script links and unknown fields, and refuses malformed trips", () => {
    const parsed = parseTripDoc({
      name: "x", extra: 1,
      days: [{ id: "d", stops: [{ id: "a", title: "A", time: "soon", place: { name: "A", lat: 1, lon: 2, website: "javascript:alert(1)" } }] }],
    });
    expect(parsed?.days[0].stops[0].place?.website).toBeUndefined();
    expect(parsed?.days[0].stops[0].time).toBeUndefined();
    expect(parsed).not.toHaveProperty("extra");
    for (const bad of [null, [], { name: "x" }, { name: "x", days: [] }, { name: "", days: [{ id: "d", stops: [] }] }, { name: "x", days: [{ id: "d", stops: [{ id: "d", title: "same id" }] }] }]) {
      expect(parseTripDoc(bad)).toBeNull();
    }
  });
});
