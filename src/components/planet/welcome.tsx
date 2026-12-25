"use client";

import { Search } from "lucide-react";
import type { SearchResult } from "@/lib/planet/geo";
import { SearchBox } from "./search-box";
import { ThemeButton } from "./trip-header";
import { Logo } from "./ui";

export function Welcome({
  onStart,
  onCancel,
}: {
  onStart: (name: string, place?: SearchResult) => void;
  /** Present when there are trips to go back to. */
  onCancel?: () => void;
}) {
  return (
    <div className="pl-fade pointer-events-none absolute inset-0 z-10 *:pointer-events-auto">
      <div className="absolute top-4 left-5 flex items-center gap-1.5 text-[14px] font-medium">
        <Logo /> planet
      </div>
      <div className="absolute top-3.5 right-4">
        <ThemeButton />
      </div>
      <div className="absolute inset-x-0 top-[13vh] mx-auto flex w-full max-w-md flex-col items-center px-5">
        <h1 className="text-[40px] leading-tight font-semibold tracking-[-0.035em]">Where to?</h1>
        <SearchBox
          regions
          autoFocus
          label="Destination"
          placeholder="Tokyo, Lisbon, Yosemite…"
          icon={<Search className="size-[18px] shrink-0 text-(--pl-text-3)" strokeWidth={1.75} />}
          className="pl-surface mt-5 h-12 w-full rounded-2xl px-4 text-[15px]"
          onPick={(place) => onStart(place.name, place)}
          onFree={(name) => onStart(name)}
        />
        <button
          type="button"
          onClick={onCancel ?? (() => onStart("Untitled trip"))}
          className="mt-3 h-8 rounded-lg px-3 text-(--pl-text-2) transition-colors hover:text-(--pl-text)"
        >
          {onCancel ? "Back to my trip" : "Start with a blank trip"}
        </button>
      </div>
    </div>
  );
}
