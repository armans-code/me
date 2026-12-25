"use client";

import { ArrowUpRight, ChevronDown, Loader2, Minus, Plus, Scan, Search, X } from "lucide-react";
import type { Ref } from "react";
import { NEARBY, type NearbyId, type SearchResult } from "@/lib/planet/geo";
import type { Day, LatLon } from "@/lib/planet/types";
import { SearchBox } from "./search-box";
import { CATEGORY_ICON, DayPlanet, IconButton, Menu, MenuItem, PrimaryButton } from "./ui";

export type Nearby = {
  category: NearbyId;
  status: "loading" | "done" | "failed";
  results: SearchResult[];
};

export function ExploreBar({
  near,
  nearby,
  stale,
  canExplore,
  searchRef,
  onPick,
  onNearby,
  onRefresh,
}: {
  near?: LatLon;
  nearby: Nearby | null;
  /** The map moved since the last lookup. */
  stale: boolean;
  /** False when zoomed out to the planet, where "nearby" means nothing. */
  canExplore: boolean;
  searchRef: Ref<HTMLInputElement>;
  onPick: (place: SearchResult) => void;
  onNearby: (category: NearbyId | null) => void;
  onRefresh: () => void;
}) {
  const label = NEARBY.find((entry) => entry.id === nearby?.category)?.label.toLowerCase();
  return (
    <>
      <div className="flex gap-2 max-md:flex-col md:flex-wrap">
        <SearchBox
          keepOpen
          label="Search the map"
          placeholder="Search the map"
          near={near}
          inputRef={searchRef}
          icon={<Search className="size-4 shrink-0 text-(--pl-text-3)" strokeWidth={1.75} />}
          trailing={
            <kbd className="rounded border border-(--pl-line) px-1.5 font-[inherit] text-[11px] text-(--pl-text-3) max-md:hidden">
              /
            </kbd>
          }
          className="pl-surface pointer-events-auto h-9 rounded-full px-3 max-md:h-11 md:w-64"
          onPick={onPick}
        />
        {canExplore && (
          <div
            role="group"
            aria-label="Show nearby"
            className="pl-fade pl-no-scrollbar pointer-events-auto flex gap-1.5 max-md:-mx-3 max-md:overflow-x-auto max-md:px-3 max-md:py-1"
          >
            {NEARBY.map(({ id, label }) => {
              const on = nearby?.category === id;
              const Icon = CATEGORY_ICON[id];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onNearby(on ? null : id)}
                  className={`pl-press flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 ${
                    on
                      ? "bg-(--pl-solid) text-(--pl-on-solid)"
                      : "pl-surface text-(--pl-text-2) hover:text-(--pl-text)"
                  }`}
                >
                  {on && nearby.status === "loading" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Icon className="size-3.5" strokeWidth={1.75} />
                  )}
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {nearby && nearby.status !== "loading" && (stale || nearby.results.length === 0) && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={onRefresh}
            className="pl-surface pl-rise pl-press pointer-events-auto h-8 rounded-full px-3.5 font-medium max-md:h-10"
          >
            {stale
              ? "Search this area"
              : nearby.status === "failed"
                ? "Couldn’t load places. Try again"
                : `No ${label} here. Move the map and try again`}
          </button>
        </div>
      )}
    </>
  );
}

export function PlaceCard({
  place,
  days,
  activeDay,
  onAdd,
  onClose,
}: {
  place: SearchResult;
  days: Day[];
  activeDay: Day;
  onAdd: (dayId: string) => void;
  onClose: () => void;
}) {
  const Icon = CATEGORY_ICON[place.category];
  const index = days.indexOf(activeDay);
  return (
    <section
      key={place.id}
      aria-label={place.name}
      className="pl-surface pl-rise pointer-events-auto w-full rounded-2xl p-3 md:w-92"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-(--pl-fill)">
          <Icon className="size-4 text-(--pl-text-2)" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-[14px] font-medium">{place.name}</h2>
          {place.address && <p className="truncate text-(--pl-text-3)">{place.address}</p>}
          {place.hours && (
            <p title={place.hours} className="truncate text-(--pl-text-3)">
              {place.hours}
            </p>
          )}
        </div>
        <IconButton label="Close" onClick={onClose} className="-mt-1 -mr-1">
          <X className="size-4" />
        </IconButton>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <div className="flex">
          <PrimaryButton
            onClick={() => onAdd(activeDay.id)}
            className={days.length > 1 ? "rounded-r-none" : ""}
          >
            <Plus className="size-4" /> Add to day {index + 1}
          </PrimaryButton>
          {days.length > 1 && (
            <Menu
              trigger={
                <PrimaryButton
                  aria-label="Choose another day"
                  className="rounded-l-none border-l border-(--pl-on-solid)/20 px-2"
                >
                  <ChevronDown className="size-4" />
                </PrimaryButton>
              }
            >
              {days.map((day, i) => (
                <MenuItem key={day.id} onSelect={() => onAdd(day.id)}>
                  <DayPlanet index={i} /> Day {i + 1}
                </MenuItem>
              ))}
            </Menu>
          )}
        </div>
        {place.website && (
          <a
            href={place.website}
            target="_blank"
            rel="noopener noreferrer"
            className="pl-press inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-(--pl-text-2) hover:bg-(--pl-fill) hover:text-(--pl-text)"
          >
            Website <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
          </a>
        )}
      </div>
    </section>
  );
}

export function MapControls({
  onZoom,
  onFit,
}: {
  onZoom: (by: number) => void;
  /** Absent when there's nothing to fit. */
  onFit?: () => void;
}) {
  return (
    <div className="pl-surface pointer-events-auto flex flex-col rounded-lg p-0.5">
      <IconButton label="Zoom in" onClick={() => onZoom(1)}>
        <Plus className="size-4" strokeWidth={1.75} />
      </IconButton>
      <IconButton label="Zoom out" onClick={() => onZoom(-1)}>
        <Minus className="size-4" strokeWidth={1.75} />
      </IconButton>
      {onFit && (
        <IconButton label="Show whole trip" onClick={onFit}>
          <Scan className="size-4" strokeWidth={1.75} />
        </IconButton>
      )}
    </div>
  );
}
