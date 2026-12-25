"use client";

import { List, Map as MapIcon, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findNearby, type NearbyId, type SearchResult } from "@/lib/planet/geo";
import { useRequestRoutes, useRoutes } from "@/lib/planet/routes";
import { dayLegs } from "@/lib/planet/schedule";
import { currentPlans, plans, usePlans, type Edit } from "@/lib/planet/store";
import { joinTrip, startSync, useSyncSignals } from "@/lib/planet/sync";
import type { Day, LatLon, Stop, Trip } from "@/lib/planet/types";
import { ExploreBar, MapControls, PlaceCard, type Nearby } from "./explore";
import { Itinerary } from "./itinerary";
import { MapPoint, PlanetMap, type MapHandle, type RouteLine } from "./map";
import { Pins } from "./pins";
import { TripHeader } from "./trip-header";
import { tripPath } from "./trip-path";
import { dayColor, Logo, PrimaryButton } from "./ui";
import { Welcome } from "./welcome";

const placesIn = (days: Day[]) =>
  days.flatMap((day) => day.stops.flatMap((stop) => stop.place ?? []));

const NO_DAYS: Day[] = [];
const NO_SPOTS: SearchResult[] = [];

/** `edit` is what its Undo button takes back, whatever has happened since. */
type Toast = { message: string; edit?: Edit };

const findShared = (shareId: string) =>
  currentPlans().trips.find((trip) => trip.share?.id === shareId);

function showTrip(map: MapHandle | null, trip: Trip, animate = true) {
  if (!map) return;
  const places = placesIn(trip.days);
  if (places.length > 0) map.fit(places, animate);
  // A blank trip has nowhere to be yet, so it stays with the planet.
  else map.fly(trip.center ?? { ...map.center(), zoom: 2 }, animate);
}

function JoinScreen({
  state,
  onRetry,
  onLeave,
}: {
  state: "loading" | "missing" | "failed";
  onRetry: () => void;
  onLeave: () => void;
}) {
  const [title, detail] = {
    loading: ["Opening the trip…", ""],
    missing: ["This trip isn’t shared anymore", "Ask whoever sent the link for a new one."],
    failed: ["The trip didn’t load", "Check your connection and try again."],
  }[state];
  return (
    <div className="pl-fade pointer-events-none absolute inset-0 z-10">
      <div className="absolute top-4 left-5 flex items-center gap-1.5 text-[14px] font-medium">
        <Logo /> planet
      </div>
      <div
        role="status"
        className="absolute inset-x-0 top-[13vh] flex flex-col items-center px-5 text-center"
      >
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.03em]">{title}</h1>
        {detail && <p className="mt-2 text-[14px] text-(--pl-text-2)">{detail}</p>}
        {state !== "loading" && (
          <PrimaryButton
            className="pointer-events-auto mt-5 max-md:h-11"
            onClick={state === "failed" ? onRetry : onLeave}
          >
            {state === "failed" ? "Try again" : "Go to my trips"}
          </PrimaryButton>
        )}
      </div>
    </div>
  );
}

/** Travel between stops, per day, and the lines that show it on the map. */
function useTripRoutes(days: Day[], activeIndex: number) {
  const known = useRoutes();
  const legs = useMemo(() => days.map((day) => dayLegs(day, known)), [days, known]);
  const all = useMemo(() => legs.flatMap((day) => [...day.values()]), [legs]);
  useRequestRoutes(all);

  const lines = useMemo<RouteLine[]>(
    () =>
      legs.flatMap((day, i) =>
        [...day.values()].map((leg) => ({
          id: leg.key,
          color: dayColor(i),
          path: leg.path,
          dotted: leg.mode === "walk" || !leg.routed,
          active: i === activeIndex,
        })),
      ),
    [legs, activeIndex],
  );
  return { legs, lines };
}

export function PlanetApp({ sharedId }: { sharedId?: string }) {
  const { trips, activeTripId } = usePlans();
  const trip = trips.find((entry) => entry.id === activeTripId) ?? null;
  const days = trip?.days ?? NO_DAYS;

  const map = useRef<MapHandle>(null);
  const search = useRef<HTMLInputElement>(null);
  const lookup = useRef<AbortController>(null);

  const [creating, setCreating] = useState(false);
  const [pickedDayId, setPickedDayId] = useState<string | null>(null);
  const [openStopId, setOpenStopId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [composingDayId, setComposingDayId] = useState<string | null>(null);
  const [preview, setPreview] = useState<SearchResult | null>(null);
  const [nearby, setNearby] = useState<Nearby | null>(null);
  const [stale, setStale] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [view, setView] = useState<"list" | "map">("list");
  const [toast, setToast] = useState<Toast | null>(null);
  // Opening someone's link: null once the trip is here, or there was no link.
  const [joining, setJoining] = useState<"loading" | "missing" | "failed" | null>(() =>
    sharedId && !findShared(sharedId) ? "loading" : null,
  );
  const [joinAttempt, setJoinAttempt] = useState(0);
  const { arrived } = useSyncSignals();

  /** On the planet, with no trip on screen. */
  const welcoming = !trip || creating || joining !== null;
  const activeDay = days.find((day) => day.id === pickedDayId) ?? days[0];
  const near = trip?.center ?? placesIn(days)[0];

  const activeIndex = activeDay ? days.indexOf(activeDay) : 0;
  const { legs, lines } = useTripRoutes(welcoming ? NO_DAYS : days, activeIndex);

  // --- Camera and places ---

  const clearExplore = () => {
    lookup.current?.abort();
    setPreview(null);
    setNearby(null);
    setStale(false);
  };

  const resetView = () => {
    clearExplore();
    setPickedDayId(null);
    setOpenStopId(null);
    setComposingDayId(null);
  };

  // --- Sharing ---

  useEffect(() => {
    if (!sharedId) return;
    const existing = findShared(sharedId);
    if (existing) return plans.openTrip(existing.id);
    const controller = new AbortController();
    joinTrip(sharedId, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setJoining(found ? null : "missing");
      })
      .catch(() => {
        if (!controller.signal.aborted) setJoining("failed");
      });
    return () => controller.abort();
  }, [sharedId, joinAttempt]);

  useEffect(
    () =>
      startSync((name) =>
        setToast({
          message: `The link to ${name} was turned off. You still have your copy.`,
        }),
      ),
    [],
  );

  // The address bar always holds the open trip's link, ready to copy.
  const shareId = creating ? undefined : trip?.share?.id;
  useEffect(() => {
    if (joining) return;
    const path = tripPath(shareId);
    if (window.location.pathname !== path) window.history.replaceState(null, "", path);
  }, [joining, shareId]);

  // --- Camera ---

  // However a trip came to be on screen (opened, created, restored by undo),
  // the map goes to it. The first one is simply there when the page loads.
  const shownTripId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (welcoming || !trip) {
      shownTripId.current = null;
    } else if (shownTripId.current !== trip.id) {
      showTrip(map.current, trip, shownTripId.current !== undefined);
      shownTripId.current = trip.id;
    }
  }, [trip, welcoming]);

  const start = (name: string, place?: SearchResult) => {
    const created = plans.createTrip(
      name,
      place && { lat: place.lat, lon: place.lon, zoom: place.zoom },
    );
    resetView();
    setCreating(false);
    setComposingDayId(created.days[0].id);
  };

  const showNearby = async (category: NearbyId | null) => {
    lookup.current?.abort();
    setStale(false);
    setPreview(null);
    if (!category || !map.current) return setNearby(null);
    const controller = new AbortController();
    lookup.current = controller;
    setNearby({ category, status: "loading", results: [] });
    try {
      const bounds = await map.current.settle();
      if (controller.signal.aborted) return;
      const results = await findNearby(category, bounds, controller.signal);
      if (!controller.signal.aborted) setNearby({ category, status: "done", results });
    } catch {
      if (!controller.signal.aborted) setNearby({ category, status: "failed", results: [] });
    }
  };

  const showPlace = (place: SearchResult) => {
    setPreview(place);
    setOpenStopId(null);
    map.current?.reveal(place);
  };

  const addStop = (dayId: string, stop: Omit<Stop, "id">) => {
    plans.addStop(dayId, stop);
    setPickedDayId(dayId);
    setOpenStopId(null);
    if (stop.place) map.current?.reveal(stop.place);
  };

  const openStop = (stop: Stop | null, dayId: string) => {
    setOpenStopId(stop?.id ?? null);
    setPickedDayId(dayId);
    setPreview(null);
    if (stop?.place) map.current?.reveal(stop.place);
  };

  const openFromMap = (stop: Stop, dayId: string) => {
    openStop(stop, dayId);
    setView("list");
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-stop="${stop.id}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };

  const undo = useCallback(() => {
    if (plans.undo()) setToast(null);
  }, [setToast]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.matches("input, textarea, [contenteditable]");
      if (event.key === "Escape") {
        // Popovers and menus close themselves first.
        if (event.defaultPrevented) return;
        if (creating && trip) setCreating(false);
        else if (typing) target.blur();
        else if (preview) setPreview(null);
        else if (openStopId) setOpenStopId(null);
        else if (nearby) setNearby(null);
        return;
      }
      if (typing || welcoming) return;
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key === "z") {
        event.preventDefault();
        undo();
      } else if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      } else if (event.key === "/") {
        event.preventDefault();
        search.current?.focus();
      } else if (event.key === "a" && activeDay) {
        event.preventDefault();
        setComposingDayId(activeDay.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeDay, creating, nearby, openStopId, preview, trip, undo, welcoming]);

  const added = new Set(placesIn(days).map((place) => `${place.lat},${place.lon}`));
  const isAdded = (place: LatLon) => added.has(`${place.lat},${place.lon}`);
  const found = welcoming ? NO_SPOTS : (nearby?.results ?? NO_SPOTS);
  const spots = useMemo(() => {
    const taken = new Set(placesIn(days).map((place) => `${place.lat},${place.lon}`));
    return found.filter((place) => !taken.has(`${place.lat},${place.lon}`));
  }, [found, days]);

  return (
    <div className="planet fixed inset-0 overflow-hidden bg-(--pl-canvas)">
      <PlanetMap
        spinning={welcoming}
        routes={lines}
        onReady={(handle) => {
          map.current = handle;
          // A new map starts at the planet and hasn't shown any trip yet.
          shownTripId.current = undefined;
        }}
        onMove={(nextZoom, byUser) => {
          setZoom(nextZoom);
          if (byUser) setStale(true);
        }}
        onBackgroundClick={() => setPreview(null)}
      >
        {(instance) => (
          <>
            {!welcoming && (
              <Pins
                map={instance}
                days={days}
                activeIndex={activeIndex}
                spots={spots}
                openStopId={openStopId}
                hoveredId={hoveredId}
                previewId={preview?.id}
                onHover={setHoveredId}
                onOpenStop={openFromMap}
                onOpenSpot={showPlace}
              />
            )}
            {preview && !welcoming && !isAdded(preview) && !spots.some((place) => place.id === preview.id) && (
              <MapPoint map={instance} at={preview} z={5}>
                <span className="pl-fade block size-4 rounded-full border-[3px] border-(--pl-panel) bg-(--pl-solid) shadow-lg" />
              </MapPoint>
            )}
          </>
        )}
      </PlanetMap>

      {joining && (
        <JoinScreen
          state={joining}
          onRetry={() => {
            setJoining("loading");
            setJoinAttempt(joinAttempt + 1);
          }}
          onLeave={() => setJoining(null)}
        />
      )}

      {welcoming && !joining && <Welcome onStart={start} onCancel={trip ? () => setCreating(false) : undefined} />}

      {trip && activeDay && !welcoming && (
        <>
          <aside
            aria-label="Itinerary"
            className={`pl-panel-in absolute z-10 flex flex-col overflow-hidden bg-(--pl-panel) max-md:inset-0 max-md:pt-[env(safe-area-inset-top)] md:inset-y-3 md:left-3 md:w-[380px] md:rounded-2xl md:shadow-(--pl-shadow) ${
              view === "map" ? "max-md:hidden" : ""
            }`}
          >
            <TripHeader
              trip={trip}
              trips={trips}
              onOpen={(target) => {
                if (target.id === trip.id) return showTrip(map.current, trip);
                plans.openTrip(target.id);
                resetView();
              }}
              onNew={() => {
                resetView();
                setCreating(true);
              }}
              onDeleted={(message) => {
                resetView();
                setToast({ message, edit: plans.lastEdit() });
              }}
            />
            <div className="pl-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-4 max-md:pb-24">
              <Itinerary
                key={trip.id}
                trip={trip}
                legs={legs}
                near={near}
                activeDayId={activeDay.id}
                openStopId={openStopId}
                hoveredId={hoveredId}
                arrived={arrived}
                onOpenStop={openStop}
                onHoverStop={setHoveredId}
                onActivateDay={(day) => {
                  setPickedDayId(day.id);
                  map.current?.fit(placesIn([day]));
                }}
                onDeleted={(message) => {
                  setHoveredId(null);
                  setOpenStopId(null);
                  setToast({ message, edit: plans.lastEdit() });
                }}
                onAddStop={addStop}
                onLocated={(place) => map.current?.reveal(place)}
                composingDayId={composingDayId}
                onCompose={setComposingDayId}
              />
              <button
                type="button"
                onClick={() => {
                  const id = plans.addDay();
                  setPickedDayId(id);
                  setComposingDayId(id);
                }}
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-3.5 font-medium text-(--pl-text-2) transition-colors hover:bg-(--pl-fill) hover:text-(--pl-text)"
              >
                <Plus className="size-3.5" /> Add day {days.length + 1}
              </button>
            </div>
          </aside>

          <div
            className={`pointer-events-none absolute inset-0 z-5 p-3 max-md:pt-[calc(12px+env(safe-area-inset-top))] md:left-[392px] ${
              view === "list" ? "max-md:hidden" : ""
            }`}
          >
            <ExploreBar
              near={near}
              nearby={nearby}
              stale={stale}
              canExplore={zoom >= 9}
              searchRef={search}
              onPick={showPlace}
              onNearby={showNearby}
              onRefresh={() => nearby && showNearby(nearby.category)}
            />
            <div className="absolute right-3 bottom-8 max-md:hidden">
              <MapControls
                onZoom={(by) => map.current?.zoomBy(by)}
                onFit={near ? () => showTrip(map.current, trip) : undefined}
              />
            </div>
            {preview && !isAdded(preview) && (
              <div className="absolute inset-x-3 bottom-8 flex justify-center max-md:bottom-22">
                <PlaceCard
                  place={preview}
                  days={days}
                  activeDay={activeDay}
                  onAdd={(dayId) => {
                    addStop(dayId, { title: preview.name, place: preview });
                    setPreview(null);
                  }}
                  onClose={() => setPreview(null)}
                />
              </div>
            )}
          </div>

          <div className="absolute inset-x-0 bottom-[calc(20px+env(safe-area-inset-bottom))] z-20 flex justify-center md:hidden">
            <button
              type="button"
              onClick={() => setView(view === "list" ? "map" : "list")}
              className="pl-press flex h-11 items-center gap-2 rounded-full bg-(--pl-solid) px-5 text-[14px] font-medium text-(--pl-on-solid) shadow-lg"
            >
              {view === "list" ? <MapIcon className="size-4" /> : <List className="size-4" />}
              {view === "list" ? "Map" : "Itinerary"}
            </button>
          </div>
        </>
      )}

      {toast && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex justify-center px-4 max-md:bottom-22">
          <div
            role="status"
            className="pl-surface pl-rise pointer-events-auto flex min-h-10 max-w-full items-center gap-1 rounded-xl py-1.5 pr-1.5 pl-3.5"
          >
            <span className="min-w-0 pr-2">{toast.message}</span>
            {toast.edit && (
              <button
                type="button"
                onClick={() => {
                  plans.undo(toast.edit);
                  setToast(null);
                }}
                className="h-7 shrink-0 rounded-lg px-2.5 font-medium hover:bg-(--pl-fill)"
              >
                Undo
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
