export type LabelItem = {
  id: string;
  /** Centre of the pin, in pixels. */
  x: number;
  y: number;
  /** Width of the label's text, in pixels. */
  width: number;
  /** Higher goes first when there isn't room for everyone. */
  priority: number;
  /** Takes up space, but never shows its name without a hover. */
  quiet?: boolean;
};

export type Side = "left" | "right";

const PIN = 13;
const GAP = 7;
const END = 10;
const HALF_HEIGHT = 13;

type Box = [left: number, top: number, right: number, bottom: number];

const overlaps = (a: Box, b: Box) =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Decides which pins can show their name, and on which side, without covering
 * another pin or name. Names stay between `view`'s edges when they can. Pins left out of the result show only on hover.
 */
export function placeLabels(
  items: LabelItem[],
  view: { left: number; right: number } = { left: -Infinity, right: Infinity },
): Map<string, Side> {
  const placed = new Map<string, Side>();
  const pins = items.map(({ id, x, y }) => ({
    id,
    box: [x - PIN, y - PIN, x + PIN, y + PIN] as Box,
  }));
  const taken: Box[] = [];
  for (const { id, x, y, width, quiet } of [...items].sort((a, b) => b.priority - a.priority)) {
    if (quiet) continue;
    const near = PIN;
    const far = PIN + GAP + width + END;
    const sides: [Side, Box][] = [
      ["right", [x + near, y - HALF_HEIGHT, x + far, y + HALF_HEIGHT]],
      ["left", [x - far, y - HALF_HEIGHT, x - near, y + HALF_HEIGHT]],
    ];
    const inView = ([, box]: [Side, Box]) => box[0] >= view.left && box[2] <= view.right;
    sides.sort((a, b) => Number(inView(b)) - Number(inView(a)));
    const free = sides.find(
      ([, box]) =>
        !pins.some((pin) => pin.id !== id && overlaps(pin.box, box)) &&
        !taken.some((other) => overlaps(other, box)),
    );
    if (!free) continue;
    placed.set(id, free[0]);
    taken.push(free[1]);
  }
  return placed;
}
