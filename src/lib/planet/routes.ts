import { useEffect, useSyncExternalStore } from "react";
import { fetchRoute } from "./geo";
import type { Leg, Route } from "./schedule";

/** null means "asked, and there is no route". */
let routes: ReadonlyMap<string, Route | null> = new Map();
const pending = new Set<string>();
const attempts = new Map<string, number>();
const listeners = new Set<() => void>();
let queue: Leg[] = [];
let active = 0;

const MAX_PARALLEL = 2;
const MAX_ATTEMPTS = 4;

function pump() {
  while (active < MAX_PARALLEL) {
    const leg = queue.shift();
    if (!leg) return;
    active++;
    fetchRoute(leg.from, leg.to, leg.mode)
      .then((route) => {
        routes = new Map(routes).set(leg.key, route);
        listeners.forEach((listener) => listener());
      })
      .catch(() => {
        // Offline or rate limited: the straight-line estimate stays on screen
        // while we wait a little longer before each new try.
        const tries = (attempts.get(leg.key) ?? 0) + 1;
        attempts.set(leg.key, tries);
        if (tries < MAX_ATTEMPTS) setTimeout(() => request([leg]), 4000 * tries);
      })
      .finally(() => {
        pending.delete(leg.key);
        active--;
        pump();
      });
  }
}

function request(legs: Leg[]) {
  for (const leg of legs) {
    if (routes.has(leg.key) || pending.has(leg.key)) continue;
    if ((attempts.get(leg.key) ?? 0) >= MAX_ATTEMPTS) continue;
    pending.add(leg.key);
    queue.push(leg);
  }
  pump();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useRoutes(): ReadonlyMap<string, Route | null> {
  return useSyncExternalStore(subscribe, () => routes, () => routes);
}

export function useRequestRoutes(legs: Leg[]) {
  useEffect(() => {
    // Legs still waiting from an older version of the plan are no longer needed.
    queue.forEach((leg) => pending.delete(leg.key));
    queue = [];
    request(legs);
  }, [legs]);
}
