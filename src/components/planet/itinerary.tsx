"use client";

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragOverEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { MoreHorizontal, Plus, Route, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatDay, formatDuration } from "@/lib/planet/format";
import type { SearchResult } from "@/lib/planet/geo";
import {
  canOptimize,
  daySchedule,
  optimizeStops,
  type Leg,
} from "@/lib/planet/schedule";
import { plans } from "@/lib/planet/store";
import type { Day, LatLon, Stop, Trip } from "@/lib/planet/types";
import { SearchBox } from "./search-box";
import { StopItem, StopRow } from "./stop-item";
import { DayPlanet, IconButton, Menu, MenuItem } from "./ui";

const SILENT = {
  onDragStart: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

/** Map pins and list badges share these numbers: located stops, in order. */
export function stopNumbers(day: Day): Map<string, number> {
  const located = day.stops.filter((stop) => stop.place);
  return new Map(located.map((stop, i) => [stop.id, i + 1]));
}

type SharedProps = {
  near?: LatLon;
  openStopId: string | null;
  /** Stop or place under the pointer, in the list or on the map. */
  hoveredId: string | null;
  /** Stops a friend just added or changed. */
  arrived: ReadonlySet<string>;
  onOpenStop: (stop: Stop | null, dayId: string) => void;
  onHoverStop: (id: string | null) => void;
  onActivateDay: (day: Day) => void;
  onDeleted: (message: string) => void;
  onAddStop: (dayId: string, stop: Omit<Stop, "id">) => void;
  onLocated: (place: LatLon) => void;
  composingDayId: string | null;
  onCompose: (dayId: string | null) => void;
};

function DaySection({
  day,
  index,
  trip,
  days,
  legs,
  active,
  dragging,
  ...shared
}: SharedProps & {
  day: Day;
  index: number;
  trip: Trip;
  days: Day[];
  legs: Map<string, Leg>;
  active: boolean;
  dragging: boolean;
}) {
  const { setNodeRef } = useDroppable({ id: day.id });
  const numbers = stopNumbers(day);
  const slots = daySchedule(day, legs);
  const travel = [...legs.values()].reduce((sum, leg) => sum + leg.duration, 0);
  const composing = shared.composingDayId === day.id;

  return (
    <section aria-label={`Day ${index + 1}`} className="pb-3">
      <div className="sticky top-0 z-10 bg-(--pl-panel) pb-0.5">
        <div
          className={`flex h-9 items-center rounded-lg pr-1 transition-colors ${
            active && days.length > 1 ? "bg-(--pl-fill)" : ""
          }`}
        >
          <button
            type="button"
            aria-pressed={active}
            onClick={() => shared.onActivateDay(day)}
            className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-lg pl-3.5 text-left"
          >
            <DayPlanet index={index} />
            <span className="font-medium">Day {index + 1}</span>
            {trip.startDate && (
              <span className="truncate text-(--pl-text-3)">{formatDay(trip.startDate, index)}</span>
            )}
            {travel > 0 && (
              <span className="ml-auto shrink-0 pr-1.5 text-[12px] text-(--pl-text-3) tabular-nums">
                {formatDuration(travel)} travel
              </span>
            )}
          </button>
          {(days.length > 1 || canOptimize(day)) && (
            <Menu
              align="end"
              trigger={
                <IconButton label={`Day ${index + 1} options`}>
                  <MoreHorizontal className="size-4" />
                </IconButton>
              }
            >
              {canOptimize(day) && (
                <MenuItem
                  onSelect={() =>
                    plans.setDays(
                      days.map((entry) =>
                        entry.id === day.id ? { ...entry, stops: optimizeStops(entry.stops) } : entry,
                      ),
                      days,
                    )
                  }
                >
                  <Route className="size-4 text-(--pl-text-3)" strokeWidth={1.75} /> Shorten the route
                </MenuItem>
              )}
              {days.length > 1 && (
                <MenuItem
                  danger
                  onSelect={() => {
                    plans.deleteDay(day.id);
                    shared.onDeleted(`Day ${index + 1} deleted`);
                  }}
                >
                  <Trash2 className="size-4" strokeWidth={1.75} /> Delete day
                </MenuItem>
              )}
            </Menu>
          )}
        </div>
      </div>

      <SortableContext items={day.stops.map((stop) => stop.id)} strategy={verticalListSortingStrategy}>
        <ol ref={setNodeRef} className="min-h-1">
          {day.stops.map((stop) => (
            <StopItem
              key={stop.id}
              stop={stop}
              number={numbers.get(stop.id) ?? null}
              days={days}
              dayIndex={index}
              leg={legs.get(stop.id)}
              slot={slots.get(stop.id)}
              near={shared.near}
              open={shared.openStopId === stop.id}
              dragging={dragging}
              hovered={shared.hoveredId === stop.id}
              arrived={shared.arrived.has(stop.id)}
              onToggle={() =>
                shared.onOpenStop(shared.openStopId === stop.id ? null : stop, day.id)
              }
              onHover={(hovering) => shared.onHoverStop(hovering ? stop.id : null)}
              onDelete={() => {
                plans.deleteStop(stop.id);
                shared.onDeleted(`${stop.title} deleted`);
              }}
              onLocated={shared.onLocated}
            />
          ))}
        </ol>
      </SortableContext>

      {composing ? (
        <SearchBox
          autoFocus
          withTime
          freeFirst
          keepOpen
          label={`Add a stop to day ${index + 1}`}
          placeholder="A place, or “Dinner 7pm”"
          near={shared.near}
          icon={<Plus className="mx-[3px] size-4 shrink-0 text-(--pl-text-3)" strokeWidth={1.75} />}
          className="mt-0.5 h-10 rounded-lg bg-(--pl-fill) px-2.5"
          onPick={(place: SearchResult, time) =>
            shared.onAddStop(day.id, { title: place.name, place, time })
          }
          onFree={(title, time) => shared.onAddStop(day.id, { title, time })}
          onLeave={() => shared.onCompose(null)}
        />
      ) : (
        <button
          type="button"
          onClick={() => shared.onCompose(day.id)}
          className="mt-0.5 flex h-10 w-full items-center gap-2 rounded-lg px-2.5 text-(--pl-text-3) transition-colors hover:bg-(--pl-fill) hover:text-(--pl-text-2)"
        >
          <Plus className="mx-[3px] size-4 shrink-0" strokeWidth={1.75} />
          Add a stop
        </button>
      )}
    </section>
  );
}

export function Itinerary({
  trip,
  legs,
  activeDayId,
  ...shared
}: SharedProps & {
  trip: Trip;
  legs: Map<string, Leg>[];
  activeDayId: string;
}) {
  // While dragging, the order lives here; the plan changes once, on drop.
  const [draft, setDraft] = useState<Day[] | null>(null);
  const [startedFrom, setStartedFrom] = useState<Day[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const days = draft ?? trip.days;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A hold, so that swiping the list still scrolls it.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
  );

  const dayOf = (id: string, within: Day[]) =>
    within.findIndex((day) => day.id === id || day.stops.some((stop) => stop.id === id));

  const reorder = (activeId: string, overId: string, current: Day[]): Day[] => {
    const from = dayOf(activeId, current);
    const to = dayOf(overId, current);
    if (from < 0 || to < 0 || activeId === overId) return current;
    const fromIndex = current[from].stops.findIndex((stop) => stop.id === activeId);
    const overIndex = current[to].stops.findIndex((stop) => stop.id === overId);
    if (from === to) {
      if (overIndex < 0) return current;
      return current.map((day, i) =>
        i === from ? { ...day, stops: arrayMove(day.stops, fromIndex, overIndex) } : day,
      );
    }
    const moved = current[from].stops[fromIndex];
    const at = overIndex < 0 ? current[to].stops.length : overIndex;
    return current.map((day, i) => {
      if (i === from) return { ...day, stops: day.stops.filter((stop) => stop.id !== activeId) };
      if (i === to) return { ...day, stops: day.stops.toSpliced(at, 0, moved) };
      return day;
    });
  };

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const current = draft ?? trip.days;
    // Within a day, dnd-kit animates the gap itself; only crossing days needs us.
    if (dayOf(String(active.id), current) !== dayOf(String(over.id), current)) {
      setDraft(reorder(String(active.id), String(over.id), current));
    }
  };

  const finish = () => {
    setDraft(null);
    setDraggedId(null);
  };

  const draggedDay = draggedId ? dayOf(draggedId, days) : -1;
  const dragged = days[draggedDay]?.stops.find((stop) => stop.id === draggedId);

  return (
    <DndContext
      // Dragging is pointer-only. Keyboard moves use Alt+arrows on the row.
      accessibility={{ announcements: SILENT }}
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active }) => {
        setDraft(trip.days);
        setStartedFrom(trip.days);
        setDraggedId(String(active.id));
        shared.onHoverStop(null);
      }}
      onDragOver={onDragOver}
      onDragCancel={finish}
      onDragEnd={({ active, over }) => {
        const next = over ? reorder(String(active.id), String(over.id), days) : days;
        if (next !== startedFrom) plans.setDays(next, startedFrom);
        finish();
      }}
    >
      {days.map((day, i) => (
        <DaySection
          key={day.id}
          day={day}
          index={i}
          trip={trip}
          days={days}
          legs={legs[i] ?? new Map()}
          active={day.id === activeDayId}
          dragging={draggedId !== null}
          {...shared}
        />
      ))}
      <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }}>
        {dragged && (
          // The dragged item includes its travel row, which isn't shown here.
          <div className={legs.some((day) => day.has(dragged.id)) ? "pt-8" : ""}>
            <div className="pl-surface cursor-grabbing rounded-lg">
              <StopRow
                stop={dragged}
                dayIndex={draggedDay}
                number={stopNumbers(days[draggedDay]).get(dragged.id) ?? null}
              />
            </div>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
