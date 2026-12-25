import { describe, expect, it } from "vitest";
import { placeLabels, type LabelItem } from "./labels";

const item = (id: string, x: number, y: number, priority = 0): LabelItem => ({
  id, x, y, width: 80, priority,
});
const place = (...items: LabelItem[]) => Object.fromEntries(placeLabels(items));

describe("map labels", () => {
  it("puts names on the right when there's room", () => {
    expect(place(item("a", 0, 0), item("b", 300, 0))).toEqual({ a: "right", b: "right" });
  });

  it("flips left rather than covering a neighbouring pin", () => {
    expect(place(item("a", 0, 0), item("b", 60, 0))).toEqual({ a: "left", b: "right" });
  });

  it("flips left at the edge of the map, and right beside the panel", () => {
    const view = { left: 400, right: 1000 };
    const sides = placeLabels([item("edge", 980, 0), item("panel", 420, 0)], view);
    expect(Object.fromEntries(sides)).toEqual({ edge: "left", panel: "right" });
  });

  it("leaves quiet pins unnamed but still avoids covering them", () => {
    const sides = place(item("a", 0, 0), { ...item("quiet", 60, 0), quiet: true });
    expect(sides).toEqual({ a: "left" });
  });

  it("gives a crowded spot to the higher priority and hides the rest", () => {
    const result = place(item("low", 0, 0), item("high", 0, 10, 5), item("mid", 0, 20, 3));
    expect(result.high).toBe("right");
    expect(result.low).toBeUndefined();
  });
});
