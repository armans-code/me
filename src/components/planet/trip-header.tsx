"use client";

import { Calendar, Check, ChevronsUpDown, Moon, Plus, Sun, Trash2, Users } from "lucide-react";
import { useRef } from "react";
import { formatRange } from "@/lib/planet/format";
import { plans } from "@/lib/planet/store";
import type { Trip } from "@/lib/planet/types";
import { ShareButton } from "./share-button";
import { TextField } from "./stop-item";
import { toggleTheme, useTheme } from "./theme";
import { Chip, IconButton, Logo, Menu, MenuItem, MenuSeparator } from "./ui";

export function ThemeButton() {
  const theme = useTheme();
  return (
    <IconButton label={theme === "dark" ? "Light mode" : "Dark mode"} onClick={toggleTheme}>
      {theme === "dark" ? (
        <Sun className="size-4" strokeWidth={1.75} />
      ) : (
        <Moon className="size-4" strokeWidth={1.75} />
      )}
    </IconButton>
  );
}

function DatePicker({ trip }: { trip: Trip }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className="relative inline-flex">
      <Chip
        icon={Calendar}
        filled={Boolean(trip.startDate)}
        onClick={() => input.current?.showPicker()}
      >
        {trip.startDate ? formatRange(trip.startDate, trip.days.length) : "Add dates"}
      </Chip>
      {/* The browser's own calendar, opened from our chip. */}
      <input
        ref={input}
        type="date"
        tabIndex={-1}
        aria-label="First day"
        value={trip.startDate ?? ""}
        onChange={(event) => plans.updateTrip({ startDate: event.target.value || undefined })}
        className="pointer-events-none absolute inset-0 -z-1 opacity-0"
      />
    </span>
  );
}

export function TripHeader({
  trip,
  trips,
  onOpen,
  onNew,
  onDeleted,
}: {
  trip: Trip;
  trips: Trip[];
  onOpen: (trip: Trip) => void;
  onNew: () => void;
  onDeleted: (message: string) => void;
}) {
  const stops = trip.days.reduce((sum, day) => sum + day.stops.length, 0);
  return (
    <header className="px-3 pt-2.5 pb-3">
      <div className="flex items-center justify-between">
        <Menu
          trigger={
            <button
              type="button"
              aria-label="Switch trip"
              className="pl-press flex h-8 items-center gap-1.5 rounded-lg px-1.5 font-medium hover:bg-(--pl-fill) data-[state=open]:bg-(--pl-fill)"
            >
              <Logo />
              planet
              <ChevronsUpDown className="size-3.5 text-(--pl-text-3)" strokeWidth={1.75} />
            </button>
          }
        >
          <div className="pl-scroll max-h-72 overflow-y-auto">
            {trips.map((entry) => (
              <MenuItem key={entry.id} onSelect={() => onOpen(entry)}>
                <span className="max-w-56 flex-1 truncate">{entry.name}</span>
                {entry.share && (
                  <Users aria-label="Shared" className="size-3.5 text-(--pl-text-3)" strokeWidth={1.75} />
                )}
                {entry.id === trip.id && <Check className="size-4 text-(--pl-text-3)" />}
              </MenuItem>
            ))}
          </div>
          <MenuSeparator />
          <MenuItem onSelect={onNew}>
            <Plus className="size-4 text-(--pl-text-3)" strokeWidth={1.75} /> New trip
          </MenuItem>
          <MenuItem
            danger
            onSelect={() => {
              plans.deleteTrip();
              onDeleted(`${trip.name} ${trip.share ? "removed" : "deleted"}`);
            }}
          >
            <Trash2 className="size-4" strokeWidth={1.75} />
            {/* A shared trip stays with everyone else who has the link. */}
            {trip.share ? "Remove from my trips" : "Delete this trip"}
          </MenuItem>
        </Menu>
        <div className="flex items-center gap-0.5">
          <ShareButton key={trip.id} trip={trip} />
          <ThemeButton />
        </div>
      </div>
      <div className="mt-3 px-2">
        <TextField
          key={trip.id}
          label="Trip name"
          required
          value={trip.name}
          className="pl-title w-full truncate bg-transparent text-[22px] leading-8 font-semibold tracking-[-0.022em]"
          onCommit={(name) => plans.updateTrip({ name })}
        />
        <div className="mt-1.5 flex items-center gap-2.5">
          <DatePicker trip={trip} />
          <span className="text-[12px] text-(--pl-text-3) tabular-nums">
            {trip.days.length} {trip.days.length === 1 ? "day" : "days"}
            {stops > 0 && ` · ${stops} ${stops === 1 ? "stop" : "stops"}`}
          </span>
        </div>
      </div>
    </header>
  );
}
