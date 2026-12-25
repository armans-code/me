import { describe, expect, it } from "vitest";
import { formatDistance, formatDuration, formatTime, parseDuration, parseTime, splitTime } from "./format";
import { canOptimize, dayLegs, daySchedule, optimizeStops, type Leg } from "./schedule";
import { nudge } from "./store";
import type { Day, Stop } from "./types";

const at = (id: string, lon: number, extra: Partial<Stop> = {}): Stop => ({
  id,
  title: id,
  place: { name: id, category: "place", lat: 0, lon },
  ...extra,
});
const day = (...stops: Stop[]): Day => ({ id: "d", stops });

describe("typed times and durations", () => {
  it("reads the ways people write a time", () => {
    expect(parseTime("9")).toBe(540);
    expect(parseTime("930")).toBe(570);
    expect(parseTime("9:30 pm")).toBe(1290);
    expect(parseTime("12am")).toBe(0);
    expect(parseTime("21:15")).toBe(1275);
    for (const bad of ["", "25", "9:75", "13pm", "noon"]) expect(parseTime(bad)).toBeNull();
  });

  it("reads durations", () => {
    expect(parseDuration("45")).toBe(45);
    expect(parseDuration("1.5h")).toBe(90);
    expect(parseDuration("1h 30m")).toBe(90);
    expect(parseDuration("0")).toBeNull();
    expect(parseDuration("soon")).toBeNull();
  });

  it("lifts a time out of a stop but leaves other numbers alone", () => {
    expect(splitTime("Dinner at 7pm")).toEqual({ text: "Dinner", time: 1140 });
    expect(splitTime("10:30 coffee with Sam")).toEqual({ text: "coffee with Sam", time: 630 });
    expect(splitTime("Pier 39")).toEqual({ text: "Pier 39" });
    expect(splitTime("7pm")).toEqual({ text: "", time: 1140 });
  });

  it("formats", () => {
    expect(formatTime(570, "en-US")).toMatch(/^9:30\sAM$/);
    expect(formatTime(1500, "en-US")).toMatch(/^1:00\sAM$/);
    expect(formatDuration(90)).toBe("1 hr 30 min");
    expect(formatDistance(1609, "en-US")).toBe("1.0 mi");
    expect(formatDistance(1500, "fr-FR")).toBe("1.5 km");
  });
});

describe("travel and schedule", () => {
  it("walks short hops, drives long ones, and skips stops without a place", () => {
    const legs = dayLegs(day(at("a", 0), { id: "x", title: "Call" }, at("b", 0.01), at("c", 0.5)), new Map());
    expect([...legs.keys()]).toEqual(["b", "c"]);
    expect(legs.get("b")?.mode).toBe("walk");
    expect(legs.get("c")?.mode).toBe("drive");
    expect(legs.get("b")?.routed).toBe(false);
  });

  const travel = (id: string, duration: number) => new Map([[id, { duration } as Leg]]);

  it("estimates the next arrival from stay and travel", () => {
    const slots = daySchedule(day(at("a", 0, { time: 600, duration: 30 }), at("b", 1)), travel("b", 12));
    expect(slots.get("b")).toEqual({ time: 645, estimated: true, late: 0 });
  });

  it("warns only when the times you set can't work", () => {
    const tight = daySchedule(day(at("a", 0, { time: 600, duration: 60 }), at("b", 1, { time: 665 })), travel("b", 20));
    expect(tight.get("b")?.late).toBe(15);
    const unknownStay = daySchedule(day(at("a", 0, { time: 600 }), at("b", 1, { time: 630 })), travel("b", 20));
    expect(unknownStay.get("b")?.late).toBe(0);
  });

  it("has nothing to estimate before the first set time", () => {
    expect(daySchedule(day(at("a", 0)), new Map()).get("a")?.time).toBeUndefined();
  });

  it("untangles a route, keeping the start and unlocated stops in place", () => {
    const note = { id: "x", title: "Call" };
    const messy = day(at("a", 0), at("d", 3), note, at("b", 1), at("c", 2));
    expect(canOptimize(messy)).toBe(true);
    expect(optimizeStops(messy.stops).map((s) => s.id)).toEqual(["a", "b", "x", "c", "d"]);
    expect(canOptimize(day(...messy.stops, at("e", 4, { time: 600 })))).toBe(false);
  });
});

describe("keyboard reordering", () => {
  const days: Day[] = [
    { id: "1", stops: [at("a", 0), at("b", 0)] },
    { id: "2", stops: [at("c", 0)] },
  ];
  const ids = (result: Day[]) => result.map((d) => d.stops.map((s) => s.id).join(""));

  it("moves within a day, across days, and stops at the ends", () => {
    expect(ids(nudge(days, "a", 1))).toEqual(["ba", "c"]);
    expect(ids(nudge(days, "b", 1))).toEqual(["a", "bc"]);
    expect(ids(nudge(days, "c", -1))).toEqual(["abc", ""]);
    expect(nudge(days, "a", -1)).toBe(days);
  });
});
