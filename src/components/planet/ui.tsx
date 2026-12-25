"use client";

import {
  BedDouble,
  Bike,
  Car,
  Coffee,
  Footprints,
  Landmark,
  MapPin,
  Martini,
  ShoppingBag,
  Sparkles,
  TrainFront,
  Trees,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { DropdownMenu, Popover } from "radix-ui";
import { useState, type ComponentProps, type ReactNode } from "react";
import type { Category, Mode } from "@/lib/planet/types";

export const CATEGORY_ICON: Record<Category, LucideIcon> = {
  food: Utensils,
  coffee: Coffee,
  bar: Martini,
  sight: Sparkles,
  museum: Landmark,
  park: Trees,
  shop: ShoppingBag,
  stay: BedDouble,
  transit: TrainFront,
  place: MapPin,
};

export const MODES: { id: Mode; label: string; icon: LucideIcon }[] = [
  { id: "walk", label: "Walk", icon: Footprints },
  { id: "bike", label: "Bike", icon: Bike },
  { id: "drive", label: "Drive", icon: Car },
];

/** Each day is a planet. The colour ties its list section to its pins and route. */
const PLANETS = [
  { base: "#f08a4b", light: "#ffcb9a" },
  { base: "#5b9cf5", light: "#b5d5ff" },
  { base: "#4fb58b", light: "#aee8cd" },
  { base: "#e56b8c", light: "#ffc0d0" },
  { base: "#a184ec", light: "#dacbff" },
  { base: "#d9a83a", light: "#fbe3a1" },
  { base: "#46b3c4", light: "#aee9f1" },
];

export const dayColor = (index: number) => PLANETS[index % PLANETS.length].base;

export function DayPlanet({ index, size = 14 }: { index: number; size?: number }) {
  const { base, light } = PLANETS[index % PLANETS.length];
  return (
    <span
      aria-hidden
      className="shrink-0 rounded-full"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 32% 28%, ${light}, ${base} 62%)`,
        boxShadow: `inset -${size / 7}px -${size / 7}px ${size / 4}px rgb(0 0 0 / 0.28)`,
      }}
    />
  );
}

export function Logo() {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a 700-byte static SVG
    <img src="/planet.svg" alt="" width={22} height={22} />
  );
}

export function IconButton({
  label,
  className = "",
  ...props
}: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`pl-press grid size-7 shrink-0 place-items-center rounded-md text-(--pl-text-3) hover:bg-(--pl-fill) hover:text-(--pl-text) data-[state=open]:bg-(--pl-fill) data-[state=open]:text-(--pl-text) max-md:size-9 ${className}`}
      {...props}
    />
  );
}

export function PrimaryButton({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={`pl-press inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-(--pl-solid) px-3 font-medium text-(--pl-on-solid) hover:opacity-90 ${className}`}
      {...props}
    />
  );
}

const SURFACE = "planet pl-surface pl-pop z-50 rounded-xl p-1";

export function Menu({
  trigger,
  children,
  align = "start",
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
}) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          collisionPadding={12}
          className={`${SURFACE} min-w-44`}
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MenuItem({
  danger = false,
  children,
  ...props
}: ComponentProps<typeof DropdownMenu.Item> & { danger?: boolean }) {
  return (
    <DropdownMenu.Item
      className={`flex h-8 items-center gap-2 rounded-lg px-2 select-none data-disabled:opacity-40 data-highlighted:bg-(--pl-fill) max-md:h-10 ${
        danger ? "text-(--pl-danger)" : ""
      }`}
      {...props}
    >
      {children}
    </DropdownMenu.Item>
  );
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="mx-1 my-1 h-px bg-(--pl-line)" />;
}

export function Chip({
  icon: Icon,
  filled,
  children,
  ...props
}: ComponentProps<"button"> & { icon: LucideIcon; filled: boolean }) {
  return (
    <button
      type="button"
      className={`pl-press inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-(--pl-line) px-2.5 text-[12px] hover:bg-(--pl-fill) data-[state=open]:bg-(--pl-fill) max-md:h-9 ${
        filled ? "text-(--pl-text)" : "text-(--pl-text-3)"
      }`}
      {...props}
    >
      <Icon className="size-3.5 shrink-0 text-(--pl-text-3)" strokeWidth={1.75} />
      <span className="truncate">{children}</span>
    </button>
  );
}

export function PopoverSurface({
  className = "",
  ...props
}: ComponentProps<typeof Popover.Content>) {
  return (
    <Popover.Portal>
      <Popover.Content
        align="start"
        sideOffset={6}
        collisionPadding={12}
        className={`${SURFACE} ${className}`}
        {...props}
      />
    </Popover.Portal>
  );
}

/**
 * A chip that opens a small list you can also type into. Typing beats a native
 * time input: "930" and "9:30pm" both work, and the list is there to click.
 */
export function ValuePicker({
  icon,
  label,
  value,
  options: steps,
  placeholder,
  startAt,
  parse,
  format,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  value: number | undefined;
  options: number[];
  placeholder: string;
  /** Option scrolled into view when nothing is set yet. */
  startAt?: number;
  parse: (input: string) => number | null;
  format: (value: number) => string;
  onChange: (value: number | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState<number | null>(null);

  // The current value belongs in the list even when it's between two steps.
  const options =
    value === undefined || steps.includes(value)
      ? steps
      : [...steps, value].sort((a, b) => a - b);
  const typed = query.trim() ? parse(query) : null;
  const needle = query.trim().toLowerCase();
  const shown =
    typed !== null
      ? [typed]
      : needle
        ? options.filter((option) => format(option).toLowerCase().startsWith(needle))
        : options;
  const highlighted = typed ?? cursor ?? (needle ? shown[0] : undefined);

  const pick = (next: number | undefined) => {
    onChange(next);
    setOpen(false);
  };

  const step = (by: 1 | -1) => {
    const from = shown.indexOf(highlighted ?? value ?? startAt ?? shown[0]);
    const next = shown[Math.min(shown.length - 1, Math.max(0, from + by))];
    if (next !== undefined) setCursor(next);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setQuery("");
        setCursor(null);
      }}
    >
      <Popover.Trigger asChild>
        <Chip icon={icon} filled={value !== undefined} aria-label={value === undefined ? `Add ${label.toLowerCase()}` : `${label}: ${format(value)}`}>
          {value === undefined ? label : format(value)}
        </Chip>
      </Popover.Trigger>
      <PopoverSurface className="w-40">
        <input
          aria-label={label}
          value={query}
          placeholder={placeholder}
          className="h-8 w-full bg-transparent px-2"
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              step(event.key === "ArrowDown" ? 1 : -1);
            } else if (event.key === "Enter" && highlighted !== undefined) {
              event.preventDefault();
              pick(highlighted);
            }
          }}
        />
        <div role="listbox" aria-label={label} className="pl-scroll max-h-52 overflow-y-auto border-t border-(--pl-line) pt-1">
          {shown.map((option) => (
            <div
              key={option}
              role="option"
              aria-selected={option === value}
              ref={(node) => {
                const target = highlighted ?? value ?? startAt;
                if (node && option === target) {
                  node.scrollIntoView({ block: cursor === null ? "center" : "nearest" });
                }
              }}
              onClick={() => pick(option)}
              className={`flex h-7 items-center rounded-lg px-2 tabular-nums hover:bg-(--pl-fill) max-md:h-10 ${
                option === highlighted ? "bg-(--pl-fill)" : ""
              } ${option === value ? "font-medium" : "text-(--pl-text-2)"}`}
            >
              {format(option)}
            </div>
          ))}
          {shown.length === 0 && (
            <p className="px-2 py-1.5 text-(--pl-text-3)">Try “{placeholder}”</p>
          )}
        </div>
        {value !== undefined && (
          <button
            type="button"
            onClick={() => pick(undefined)}
            className="mt-1 h-7 w-full rounded-lg px-2 text-left text-(--pl-text-3) hover:bg-(--pl-fill) hover:text-(--pl-text) max-md:h-10"
          >
            Clear
          </button>
        )}
      </PopoverSurface>
    </Popover.Root>
  );
}
