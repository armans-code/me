"use client";

import { CornerDownLeft, Loader2, Plus } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { formatTime, splitTime } from "@/lib/planet/format";
import { searchPlaces, type SearchResult } from "@/lib/planet/geo";
import type { LatLon } from "@/lib/planet/types";
import { CATEGORY_ICON, PopoverSurface } from "./ui";

type Found = { query: string; results: SearchResult[]; failed: boolean };
const NOTHING: Found = { query: "", results: [], failed: false };

function usePlaceSearch(query: string, near: LatLon | undefined, regions: boolean) {
  const [found, setFound] = useState<Found>(NOTHING);
  const lat = near?.lat;
  const lon = near?.lon;

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(query, {
        near: lat !== undefined && lon !== undefined ? { lat, lon } : undefined,
        regions,
        signal: controller.signal,
      })
        .then((results) => setFound({ query, results, failed: false }))
        .catch(() => {
          if (!controller.signal.aborted) setFound({ query, results: [], failed: true });
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, lat, lon, regions]);

  if (query.length < 2) return { ...NOTHING, loading: false };
  // Older results stay up while new ones load, so the list doesn't flicker.
  return { ...found, loading: found.query !== query };
}

type Row = { kind: "free" } | { kind: "place"; place: SearchResult };

/**
 * One search field for the whole app: destination, stop, location and map.
 * With `onFree`, whatever was typed can be used as is, without a place.
 */
export function SearchBox({
  label,
  placeholder,
  near,
  regions = false,
  initial = "",
  withTime = false,
  freeFirst = false,
  inline = false,
  autoFocus = false,
  keepOpen = false,
  icon,
  trailing,
  className = "",
  inputRef,
  onPick,
  onFree,
  onLeave,
}: {
  label: string;
  placeholder: string;
  near?: LatLon;
  regions?: boolean;
  initial?: string;
  /** Lets "Dinner 7pm" set the time as well. */
  withTime?: boolean;
  freeFirst?: boolean;
  /** Renders results below the field instead of in a popover. */
  inline?: boolean;
  autoFocus?: boolean;
  /** Clears the field after a pick, ready for the next one. */
  keepOpen?: boolean;
  icon?: ReactNode;
  trailing?: ReactNode;
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  onPick: (place: SearchResult, time?: number) => void;
  onFree?: (text: string, time?: number) => void;
  /** Escape, or focus leaving an empty field. */
  onLeave?: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(inline);
  const [cursor, setCursor] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  /** Goes up whenever a search still in flight should no longer be acted on. */
  const turn = useRef(0);

  const { text, time } = withTime ? splitTime(value) : { text: value.trim(), time: undefined };
  const { results, loading, failed } = usePlaceSearch(text, near, regions);

  const free: Row[] = onFree && text ? [{ kind: "free" }] : [];
  const places: Row[] = results.map((place) => ({ kind: "place", place }));
  const rows = freeFirst ? [...free, ...places] : [...places, ...free];
  const index = Math.min(cursor, rows.length - 1);
  const visible = open && text.length > 0;

  const choose = (row: Row | undefined) => {
    if (!row) return;
    turn.current++;
    if (row.kind === "free") onFree?.(text, time);
    else onPick(row.place, time);
    setValue(keepOpen ? "" : row.kind === "free" ? text : row.place.name);
    setCursor(0);
    setOpen(inline);
  };

  /** Enter pressed before results arrived: wait for them, take the best one. */
  const chooseFirst = async () => {
    if (text.length < 2) return;
    const mine = ++turn.current;
    const found = await searchPlaces(text, { near, regions }).catch(() => []);
    if (turn.current !== mine || !box.current) return;
    choose(found[0] ? { kind: "place", place: found[0] } : free[0]);
  };

  const list = (
    <>
      <div id={listId} role="listbox" aria-label={label}>
        {rows.map((row, i) => {
          const Icon = row.kind === "free" ? Plus : CATEGORY_ICON[row.place.category];
          return (
            <div
              key={row.kind === "free" ? "free" : row.place.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === index}
              // Keeps focus in the field, so picking with the mouse never blurs it.
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setCursor(i)}
              onClick={() => choose(row)}
              className={`flex min-h-10 items-center gap-2.5 rounded-lg px-2 py-1 ${
                i === index ? "bg-(--pl-fill)" : ""
              }`}
            >
              <Icon className="size-4 shrink-0 text-(--pl-text-3)" strokeWidth={1.75} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {row.kind === "place" ? row.place.name : regions ? `Name it “${text}”` : `Add “${text}”`}
                </span>
                {row.kind === "place" && row.place.address && (
                  <span className="block truncate text-[12px] text-(--pl-text-3)">
                    {row.place.address}
                  </span>
                )}
              </span>
              {time !== undefined && i === index && (
                <span className="shrink-0 text-[12px] text-(--pl-text-2) tabular-nums">
                  {formatTime(time)}
                </span>
              )}
              {i === index && (
                <CornerDownLeft aria-hidden className="size-3.5 shrink-0 text-(--pl-text-3) max-md:hidden" strokeWidth={1.75} />
              )}
            </div>
          );
        })}
      </div>
      {results.length === 0 && text.length > 1 && (
        <p role="status" className="px-2 py-2 text-(--pl-text-3)">
          {loading
            ? "Searching…"
            : failed
              ? "Search isn’t responding. Try again in a moment."
              : "No places found."}
        </p>
      )}
    </>
  );

  const field = (
    <div ref={box} className={`flex items-center gap-2 ${className}`}>
      {icon}
      <input
        ref={inputRef}
        role="combobox"
        aria-label={label}
        aria-expanded={visible}
        aria-controls={listId}
        aria-activedescendant={visible && rows.length > 0 ? `${listId}-${index}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="go"
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        className="h-full min-w-0 flex-1 bg-transparent"
        onFocus={(event) => {
          setOpen(true);
          if (initial) event.target.select();
        }}
        onBlur={() => {
          turn.current++;
          if (inline) return;
          setOpen(false);
          if (!value.trim()) onLeave?.();
        }}
        onChange={(event) => {
          turn.current++;
          setValue(event.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (rows.length === 0) return;
            event.preventDefault();
            const by = event.key === "ArrowDown" ? 1 : -1;
            setCursor((index + by + rows.length) % rows.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            const row = rows[index];
            if (loading && !(freeFirst && row?.kind === "free")) void chooseFirst();
            else choose(row);
          } else if (event.key === "Escape" && !inline) {
            // The first press clears the field. An empty field lets Escape through.
            if (!value) return event.currentTarget.blur();
            event.stopPropagation();
            turn.current++;
            setValue("");
          }
        }}
      />
      {loading && results.length > 0 ? (
        <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-(--pl-text-3)" />
      ) : (
        !value && trailing
      )}
    </div>
  );

  if (inline) {
    return (
      <>
        {field}
        {visible && <div className="mt-1 border-t border-(--pl-line) pt-1">{list}</div>}
      </>
    );
  }

  return (
    <Popover.Root open={visible}>
      <Popover.Anchor asChild>{field}</Popover.Anchor>
      <PopoverSurface
        className="w-(--radix-popover-trigger-width) min-w-64"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        {list}
      </PopoverSurface>
    </Popover.Root>
  );
}
