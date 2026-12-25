"use client";

import type { Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { formatTime } from "@/lib/planet/format";
import type { SearchResult } from "@/lib/planet/geo";
import { placeLabels, type LabelItem, type Side } from "@/lib/planet/labels";
import { same } from "@/lib/planet/merge";
import type { Day, Place, Stop } from "@/lib/planet/types";
import { isWide, MapPoint, PANEL } from "./map";
import { stopNumbers } from "./itinerary";
import { CATEGORY_ICON, dayColor } from "./ui";

/** How much of a name shows before you hover. Matches `max-width` in the CSS. */
const PREVIEW_WIDTH = 120;

/** More names than this and the map stops being something you can scan. */
const NAMED_SPOTS = 14;

let pen: CanvasRenderingContext2D | null = null;
function previewWidth(name: string): number {
  if (!pen) {
    pen = document.createElement("canvas").getContext("2d");
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-planet");
    if (pen) pen.font = `500 12px ${family || "sans-serif"}`;
  }
  return Math.min(PREVIEW_WIDTH, pen?.measureText(name).width ?? PREVIEW_WIDTH);
}

type Labelled = Pick<LabelItem, "id" | "priority" | "quiet"> & { at: Place; name: string };

/** Which names fit, kept up to date while the map moves. */
function useLabelSides(map: MapLibre, items: Labelled[]): Map<string, Side> {
  const [sides, setSides] = useState<Map<string, Side>>(new Map());
  useEffect(() => {
    const measured = items.map((item) => ({ ...item, width: previewWidth(item.name) }));
    let frame = 0;
    const update = () => {
      frame = 0;
      const next = placeLabels(
        measured.map(({ id, at, width, priority, quiet }) => {
          const { x, y } = map.project([at.lon, at.lat]);
          return { id, x, y, width, priority, quiet };
        }),
        { left: isWide() ? PANEL : 0, right: map.getContainer().clientWidth },
      );
      setSides((now) => (same([...now].sort(), [...next].sort()) ? now : next));
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(update);
    };
    schedule();
    // Panning moves every pin alike, so the edges can wait until it stops.
    map.on("zoom", schedule);
    map.on("moveend", schedule);
    return () => {
      cancelAnimationFrame(frame);
      map.off("zoom", schedule);
      map.off("moveend", schedule);
    };
  }, [map, items]);
  return sides;
}

function Pin({
  name,
  detail,
  label,
  side,
  on,
  dimmed = false,
  plain = false,
  onHover,
  onClick,
  children,
}: {
  name: string;
  /** Added to the name on hover. */
  detail?: string;
  /** For screen readers. */
  label: string;
  /** Undefined when the name doesn't fit until you hover. */
  side: Side | undefined;
  on: boolean;
  dimmed?: boolean;
  /** Bare text at rest, so suggestions sit behind the stops you chose. */
  plain?: boolean;
  onHover: (hovering: boolean) => void;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-on={on}
      data-side={side ?? "right"}
      data-shown={on || side !== undefined}
      data-dimmed={dimmed && !on}
      data-plain={plain && !on}
      onPointerEnter={(event) => event.pointerType === "mouse" && onHover(true)}
      onPointerLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="pl-pin"
    >
      <span aria-hidden className="pl-pin-label">
        <span className="pl-pin-name">{name}</span>
        {on && detail && <span className="pl-fade shrink-0 text-(--pl-text-3)">{detail}</span>}
      </span>
      {children}
    </button>
  );
}

export function Pins({
  map,
  days,
  activeIndex,
  spots,
  openStopId,
  hoveredId,
  previewId,
  onHover,
  onOpenStop,
  onOpenSpot,
}: {
  map: MapLibre;
  days: Day[];
  activeIndex: number;
  /** Nearby places that aren't in the trip yet. */
  spots: SearchResult[];
  openStopId: string | null;
  hoveredId: string | null;
  previewId: string | undefined;
  onHover: (id: string | null) => void;
  onOpenStop: (stop: Stop, dayId: string) => void;
  onOpenSpot: (place: SearchResult) => void;
}) {
  const items = useMemo<Labelled[]>(
    () => [
      ...days.flatMap((day, i) =>
        day.stops.flatMap(({ id, title, place }) =>
          place ? [{ id, name: title, at: place, priority: i === activeIndex ? 1000 : 500 }] : [],
        ),
      ),
      // Spots arrive best first, so earlier ones get their name shown.
      ...spots.map((place, i) => ({
        id: place.id,
        name: place.name,
        at: place,
        priority: -i,
        quiet: i >= NAMED_SPOTS,
      })),
    ],
    [days, activeIndex, spots],
  );
  const sides = useLabelSides(map, items);

  return (
    <>
      {days.map((day, i) => {
        const numbers = stopNumbers(day);
        return day.stops.map((stop) => {
          if (!stop.place) return null;
          const on = stop.id === openStopId || stop.id === hoveredId;
          const number = numbers.get(stop.id);
          return (
            <MapPoint key={stop.id} map={map} at={stop.place} z={on ? 6 : i === activeIndex ? 4 : 3}>
              <Pin
                name={stop.title}
                detail={stop.time === undefined ? undefined : formatTime(stop.time)}
                label={`Day ${i + 1}, stop ${number}: ${stop.title}`}
                side={sides.get(stop.id)}
                on={on}
                dimmed={i !== activeIndex}
                onHover={(hovering) => onHover(hovering ? stop.id : null)}
                onClick={() => onOpenStop(stop, day.id)}
              >
                <span
                  className="pl-pin-dot text-[11px] font-semibold text-[#101116] tabular-nums"
                  style={{ background: dayColor(i) }}
                >
                  {number}
                </span>
              </Pin>
            </MapPoint>
          );
        });
      })}
      {spots.map((place) => {
        const Icon = CATEGORY_ICON[place.category];
        const open = place.id === previewId;
        const on = open || place.id === hoveredId;
        return (
          <MapPoint key={place.id} map={map} at={place} z={on ? 5 : 1}>
            <Pin
              name={place.name}
              plain
              label={place.name}
              side={sides.get(place.id)}
              on={on}
              onHover={(hovering) => onHover(hovering ? place.id : null)}
              onClick={() => onOpenSpot(place)}
            >
              <span
                className={`pl-pin-dot ${
                  open ? "bg-(--pl-solid) text-(--pl-on-solid)" : "bg-(--pl-raised) text-(--pl-text-2)"
                }`}
              >
                <Icon className="size-3" strokeWidth={2} />
              </span>
            </Pin>
          </MapPoint>
        );
      })}
    </>
  );
}
