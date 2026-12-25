"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowUpRight, Clock, Hourglass, MapPin, MoreHorizontal, Trash2, TriangleAlert } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import {
  formatDistance,
  formatDuration,
  formatTime,
  parseDuration,
  parseTime,
} from "@/lib/planet/format";
import type { Leg, Slot } from "@/lib/planet/schedule";
import { plans } from "@/lib/planet/store";
import type { Day, LatLon, Stop } from "@/lib/planet/types";
import { SearchBox } from "./search-box";
import {
  Chip,
  DayPlanet,
  IconButton,
  Menu,
  MenuItem,
  MenuSeparator,
  MODES,
  PopoverSurface,
  ValuePicker,
  dayColor,
} from "./ui";

const TIMES = Array.from({ length: 48 }, (_, i) => i * 30);
const STAYS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];

function LegRow({ stopId, leg, late }: { stopId: string; leg: Leg; late: number }) {
  const mode = MODES.find((entry) => entry.id === leg.mode) ?? MODES[0];
  return (
    <div className="relative flex h-8 items-center gap-2 pl-[42px] text-[12px] text-(--pl-text-3)">
      <span aria-hidden className="absolute inset-y-0 left-[21px] border-l border-dashed border-(--pl-line)" />
      <Menu
        trigger={
          <button
            type="button"
            aria-label={`${mode.label}, ${formatDuration(leg.duration)}. Change how you get there`}
            className="pl-press -ml-1.5 flex h-6 items-center gap-1.5 rounded-md px-1.5 tabular-nums hover:bg-(--pl-fill) hover:text-(--pl-text-2) data-[state=open]:bg-(--pl-fill)"
          >
            <mode.icon className="size-3.5" strokeWidth={1.75} />
            {leg.routed ? "" : "~"}
            {formatDuration(leg.duration)}
            <span aria-hidden>·</span>
            {formatDistance(leg.distance)}
          </button>
        }
      >
        {MODES.map(({ id, label, icon: Icon }) => (
          <MenuItem key={id} onSelect={() => plans.updateStop(stopId, { mode: id })}>
            <Icon className="size-4 text-(--pl-text-3)" strokeWidth={1.75} />
            <span className={id === leg.mode ? "font-medium" : ""}>{label}</span>
          </MenuItem>
        ))}
      </Menu>
      {late > 0 && (
        <span
          title="You’d arrive after the time you set, given the stops before this one"
          className="flex min-w-0 items-center gap-1 text-(--pl-warn)"
        >
          <TriangleAlert className="size-3.5 shrink-0" strokeWidth={1.75} />
          <span className="truncate">{formatDuration(late)} late</span>
        </span>
      )}
    </div>
  );
}

function Badge({ number, dayIndex }: { number: number | null; dayIndex: number }) {
  if (number === null) {
    return (
      <span className="grid size-[22px] shrink-0 place-items-center">
        <span className="size-2 rounded-full border-[1.5px] border-(--pl-text-3)" />
      </span>
    );
  }
  return (
    <span
      className="grid size-[22px] shrink-0 place-items-center rounded-full text-[11px] font-semibold text-[#101116] tabular-nums"
      style={{ background: dayColor(dayIndex) }}
    >
      {number}
    </span>
  );
}

/** The row as it looks at rest. Also what follows the pointer during a drag. */
export function StopRow({
  stop,
  number,
  dayIndex,
  slot,
}: {
  stop: Stop;
  number: number | null;
  dayIndex: number;
  slot?: Slot;
}) {
  const detail = [stop.place?.name !== stop.title ? stop.place?.name : undefined, stop.place?.address]
    .filter(Boolean)
    .join(" · ");
  return (
    <span className="flex w-full items-start gap-2.5 px-2.5 py-2 text-left">
      <Badge number={number} dayIndex={dayIndex} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-[22px] font-medium">{stop.title}</span>
        {(detail || stop.note) && (
          <span className="block truncate text-[12px] text-(--pl-text-3)">{detail || stop.note}</span>
        )}
      </span>
      {slot?.time !== undefined && (
        <span
          title={slot.estimated ? "Estimated from the stops before it" : undefined}
          className={`shrink-0 text-[12px] leading-[22px] tabular-nums ${
            slot.estimated ? "text-(--pl-text-3)" : "text-(--pl-text)"
          }`}
        >
          {slot.estimated ? "~" : ""}
          {formatTime(slot.time)}
        </span>
      )}
    </span>
  );
}

/** Commits on blur or Enter so each edit is a single undo step. */
function TextField({
  value,
  label,
  multiline = false,
  required = false,
  className,
  placeholder,
  onCommit,
}: {
  value: string;
  label: string;
  multiline?: boolean;
  required?: boolean;
  className: string;
  placeholder?: string;
  onCommit: (value: string) => void;
}) {
  const Tag = multiline ? "textarea" : "input";
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const valueAtFocus = useRef(value);

  // Follows undo and friends' edits, but never replaces what's being typed.
  useEffect(() => {
    if (field.current && field.current !== document.activeElement) field.current.value = value;
  }, [value]);

  return (
    <Tag
      ref={field}
      aria-label={label}
      defaultValue={value}
      placeholder={placeholder}
      {...(multiline ? { rows: 1 } : {})}
      className={className}
      onFocus={() => {
        valueAtFocus.current = value;
      }}
      onBlur={(event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const next = event.target.value.trim();
        // Nothing typed: show the latest, which a friend may have just changed.
        const untouched = next === valueAtFocus.current;
        if (untouched || (required && !next)) event.target.value = value;
        else if (next !== value) onCommit(next);
      }}
      onKeyDown={(event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter" && !(multiline && event.shiftKey)) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

export { TextField };

function StopEditor({
  stop,
  number,
  days,
  dayIndex,
  near,
  suggestedTime,
  onClose,
  onDelete,
  onLocated,
}: {
  stop: Stop;
  number: number | null;
  days: Day[];
  dayIndex: number;
  near?: LatLon;
  suggestedTime?: number;
  onClose: () => void;
  onDelete: () => void;
  onLocated: (place: LatLon) => void;
}) {
  const [locating, setLocating] = useState(false);
  const { place } = stop;

  return (
    <div className="pl-fade px-2.5 py-2">
      <div className="flex items-start gap-2.5">
        <button type="button" aria-label="Close details" onClick={onClose} className="rounded-full">
          <Badge number={number} dayIndex={dayIndex} />
        </button>
        <TextField
          label="Name"
          required
          value={stop.title}
          className="h-[22px] min-w-0 flex-1 bg-transparent text-[14px] font-medium"
          onCommit={(title) => plans.updateStop(stop.id, { title })}
        />
        <Menu
          align="end"
          trigger={
            <IconButton label="More" className="-my-0.5 -mr-1">
              <MoreHorizontal className="size-4" />
            </IconButton>
          }
        >
          {days.map((day, i) =>
            i === dayIndex ? null : (
              <MenuItem key={day.id} onSelect={() => plans.moveStop(stop.id, day.id)}>
                <DayPlanet index={i} /> Move to day {i + 1}
              </MenuItem>
            ),
          )}
          {days.length > 1 && <MenuSeparator />}
          <MenuItem danger onSelect={onDelete}>
            <Trash2 className="size-4" strokeWidth={1.75} /> Delete
          </MenuItem>
        </Menu>
      </div>
      <div className="pl-8">
        <div className="mt-2 flex flex-wrap gap-1.5">
          <ValuePicker
            icon={Clock}
            label="Time"
            placeholder="9:30am"
            value={stop.time}
            startAt={suggestedTime === undefined ? 540 : Math.round(suggestedTime / 30) * 30}
            options={TIMES}
            parse={parseTime}
            format={formatTime}
            onChange={(time) => plans.updateStop(stop.id, { time })}
          />
          <ValuePicker
            icon={Hourglass}
            label="Duration"
            placeholder="1h 30m"
            value={stop.duration}
            startAt={60}
            options={STAYS}
            parse={parseDuration}
            format={formatDuration}
            onChange={(duration) => plans.updateStop(stop.id, { duration })}
          />
          <Popover.Root open={locating} onOpenChange={setLocating}>
            <Popover.Trigger asChild>
              <Chip icon={MapPin} filled={Boolean(place)}>
                {place?.name ?? "Location"}
              </Chip>
            </Popover.Trigger>
            <PopoverSurface className="w-72">
              <SearchBox
                inline
                label="Location"
                placeholder="Search for a place"
                initial={place ? "" : stop.title}
                near={near}
                className="h-8 px-2"
                onPick={(found) => {
                  plans.updateStop(stop.id, { place: found });
                  setLocating(false);
                  onLocated(found);
                }}
              />
              {place && (
                <button
                  type="button"
                  onClick={() => {
                    plans.updateStop(stop.id, { place: undefined, mode: undefined });
                    setLocating(false);
                  }}
                  className="mt-1 h-8 w-full rounded-lg px-2 text-left text-(--pl-text-3) hover:bg-(--pl-fill) hover:text-(--pl-text)"
                >
                  Remove location
                </button>
              )}
            </PopoverSurface>
          </Popover.Root>
        </div>
        <TextField
          multiline
          label="Note"
          placeholder="Add a note"
          value={stop.note ?? ""}
          className="mt-2.5 field-sizing-content max-h-40 min-h-6 w-full resize-none bg-transparent text-(--pl-text-2)"
          onCommit={(note) => plans.updateStop(stop.id, { note: note || undefined })}
        />
        {place?.website && (
          <a
            href={place.website}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-1 inline-flex items-center gap-1 text-[12px] text-(--pl-text-2) hover:text-(--pl-text)"
          >
            Website <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
          </a>
        )}
      </div>
    </div>
  );
}

export function StopItem({
  stop,
  number,
  days,
  dayIndex,
  leg,
  slot,
  near,
  open,
  dragging,
  hovered,
  arrived,
  onToggle,
  onHover,
  onDelete,
  onLocated,
}: {
  stop: Stop;
  number: number | null;
  days: Day[];
  dayIndex: number;
  leg?: Leg;
  slot?: Slot;
  near?: LatLon;
  open: boolean;
  /** True while any stop is being dragged. */
  dragging: boolean;
  hovered: boolean;
  /** True for a moment after a friend added or changed this stop. */
  arrived: boolean;
  onToggle: () => void;
  onHover: (hovering: boolean) => void;
  onDelete: () => void;
  onLocated: (place: LatLon) => void;
}) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: stop.id,
    disabled: open,
  });

  return (
    <li
      ref={setNodeRef}
      data-stop={stop.id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "opacity-0" : ""}
    >
      {leg && (
        <div className={`transition-opacity duration-150 ${dragging ? "opacity-0" : ""}`}>
          <LegRow stopId={stop.id} leg={leg} late={slot?.late ?? 0} />
        </div>
      )}
      <div
        onPointerEnter={() => onHover(true)}
        onPointerLeave={() => onHover(false)}
        className={`rounded-lg transition-colors duration-100 ${
          open || (hovered && !dragging) ? "bg-(--pl-fill)" : ""
        } ${arrived ? "pl-arrived" : ""}`}
      >
        {open ? (
          <StopEditor
            stop={stop}
            number={number}
            days={days}
            dayIndex={dayIndex}
            near={near}
            suggestedTime={slot?.time}
            onClose={onToggle}
            onDelete={onDelete}
            onLocated={onLocated}
          />
        ) : (
          <button
            type="button"
            {...listeners}
            onClick={onToggle}
            aria-expanded={false}
            onKeyDown={(event) => {
              if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
                event.preventDefault();
                plans.nudgeStop(stop.id, event.key === "ArrowUp" ? -1 : 1);
              } else if (event.key === "Backspace" || event.key === "Delete") {
                event.preventDefault();
                onDelete();
              }
            }}
            className="block w-full touch-manipulation rounded-lg select-none"
          >
            <StopRow stop={stop} number={number} dayIndex={dayIndex} slot={slot} />
          </button>
        )}
      </div>
    </li>
  );
}
