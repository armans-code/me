import { useSyncExternalStore } from "react";
import { mergeDocs, same, toDoc } from "./merge";
import { pollDelay } from "./polling";
import { currentPlans, onPlansChange, plans } from "./store";
import { parseTripDoc } from "./trip-doc";
import type { Share, Trip, TripDoc } from "./types";

/*
 * Edits land in this browser first and are sent a moment later. While a shared
 * trip is open and in use we also ask for changes every few seconds. When both sides have
 * changed, the two are merged against the last copy they had in common.
 */
const SEND_DELAY = 500;
/** How long to leave the server alone after it says we've asked too much. */
const REST_AFTER_LIMIT = 60_000;
const MAX_KEEPALIVE = 60_000;

const urlOf = (id: string) => `/api/planet/trips/${id}`;

/** 128 random bits, as 22 URL-safe characters. */
function secret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

async function readShared(response: Response): Promise<{ version: number; doc: TripDoc }> {
  const body = (await response.json()) as { version?: unknown; doc?: unknown };
  const doc = parseTripDoc(body.doc);
  if (!doc || typeof body.version !== "number") throw new Error("Unreadable trip");
  return { version: body.version, doc };
}

function put(id: string, body: { doc: TripDoc; version: number; ownerKey?: string }) {
  const payload = JSON.stringify(body);
  return fetch(urlOf(id), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: payload,
    // Lets the last edit leave even as the tab closes.
    keepalive: document.visibilityState === "hidden" && payload.length < MAX_KEEPALIVE,
  });
}

// --- What the interface can observe ---

type Signals = {
  /** Shared trips whose latest edits haven't reached the server. */
  unsent: ReadonlySet<string>;
  /** Stops a friend just added or changed. */
  arrived: ReadonlySet<string>;
};
let signals: Signals = { unsent: new Set(), arrived: new Set() };
const listeners = new Set<() => void>();
let arrivalTimer: ReturnType<typeof setTimeout> | undefined;

function signal(change: Partial<Signals>) {
  signals = { ...signals, ...change };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useSyncSignals(): Signals {
  return useSyncExternalStore(subscribe, () => signals, () => signals);
}

function markUnsent(id: string, unsent: boolean) {
  if (signals.unsent.has(id) === unsent) return;
  const next = new Set(signals.unsent);
  if (unsent) next.add(id);
  else next.delete(id);
  signal({ unsent: next });
}

let lastActive = 0;
let restUntil = 0;

function announce(before: TripDoc, after: TripDoc) {
  const known = new Map(before.days.flatMap((day) => day.stops.map((stop) => [stop.id, stop])));
  const arrived = after.days
    .flatMap((day) => day.stops)
    .filter((stop) => !same(known.get(stop.id), stop))
    .map((stop) => stop.id);
  if (arrived.length === 0) return;
  lastActive = Date.now();
  signal({ arrived: new Set(arrived) });
  clearTimeout(arrivalTimer);
  arrivalTimer = setTimeout(() => signal({ arrived: new Set() }), 1800);
}

// --- Sharing ---

/** Why a link couldn't be made, in words for the person who asked. */
export class ShareError extends Error {}

const REFUSALS: Record<number, string> = {
  413: "This trip is too big to share. Try shortening its notes.",
  429: "That’s a lot of sharing for one day. Try again tomorrow.",
  507: "planet is out of room for new links right now. Try again later.",
};

/** Resolves once the server has the trip, so a copied link always works. */
export async function shareTrip(trip: Trip): Promise<string> {
  const id = secret();
  const ownerKey = secret();
  const doc = toDoc(trip);
  const response = await put(id, { doc, version: 0, ownerKey });
  if (!response.ok) {
    throw new ShareError(
      REFUSALS[response.status] ?? "That didn’t work. Try again in a moment.",
    );
  }
  const { version } = (await response.json()) as { version: number };
  plans.setShare(trip.id, { id, ownerKey, version, base: doc });
  return id;
}

export async function stopSharing(trip: Trip) {
  const share = trip.share;
  if (!share?.ownerKey) return;
  const response = await fetch(urlOf(share.id), {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ownerKey: share.ownerKey }),
  });
  // 404 means the link is already off, which is what was asked for.
  if (!response.ok && response.status !== 404) {
    throw new Error(`Couldn't stop sharing (${response.status})`);
  }
  plans.setShare(trip.id, undefined);
}

/** Opens a trip from its link. Returns false when the link is no longer on. */
export async function joinTrip(id: string, signal: AbortSignal): Promise<boolean> {
  const response = await fetch(urlOf(id), { signal });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`Couldn't open the trip (${response.status})`);
  const { version, doc } = await readShared(response);
  if (!signal.aborted) plans.addShared(doc, { id, version, base: doc });
  return true;
}

// --- Keeping up ---

const busy = new Set<string>();

function find(shareId: string): (Trip & { share: Share }) | undefined {
  return currentPlans().trips.find(
    (trip): trip is Trip & { share: Share } => trip.share?.id === shareId,
  );
}

const isDirty = (trip: Trip & { share: Share }) => !same(toDoc(trip), trip.share.base);

/** Brings one trip level with the server, in both directions. */
async function sync(shareId: string, onEnded: (name: string) => void) {
  if (busy.has(shareId) || Date.now() < restUntil) return;
  busy.add(shareId);
  try {
    // Each round either finishes or takes in a newer version and tries again.
    for (let round = 0; round < 5; round++) {
      const trip = find(shareId);
      if (!trip) return;
      const { version, base, ownerKey } = trip.share;
      const doc = toDoc(trip);
      const dirty = isDirty(trip);
      const response = dirty
        ? await put(shareId, { doc, version })
        : await fetch(`${urlOf(shareId)}?version=${version}`);

      if (response.status === 404) {
        plans.setShare(trip.id, undefined);
        markUnsent(shareId, false);
        return onEnded(trip.name);
      }
      if (response.status === 204) return markUnsent(shareId, false);
      if (response.status === 429) restUntil = Date.now() + REST_AFTER_LIMIT;
      if (!response.ok && response.status !== 409) throw new Error(String(response.status));

      if (dirty && response.ok) {
        const saved = (await response.json()) as { version: number };
        plans.setShare(trip.id, { id: shareId, ownerKey, version: saved.version, base: doc });
        const latest = find(shareId);
        if (!latest || !isDirty(latest)) return markUnsent(shareId, false);
        continue;
      }

      const theirs = await readShared(response);
      const latest = find(shareId);
      if (!latest || latest.share.version !== version) continue;
      const mine = toDoc(latest);
      const merged = mergeDocs(base, mine, theirs.doc);
      plans.receive(trip.id, merged, {
        id: shareId,
        ownerKey,
        version: theirs.version,
        base: theirs.doc,
      });
      announce(mine, merged);
      if (same(merged, theirs.doc)) return markUnsent(shareId, false);
    }
  } catch {
    // Offline or a server error. Nothing is lost: the edits are in this
    // browser, and the next change or poll tries again.
    const trip = find(shareId);
    if (trip && isDirty(trip)) markUnsent(shareId, true);
  } finally {
    busy.delete(shareId);
  }
}

const ACTIVITY = ["pointermove", "pointerdown", "keydown", "wheel"] as const;

/** `onEnded` runs when a trip's owner turned its link off. */
export function startSync(onEnded: (name: string) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let nextPoll: ReturnType<typeof setTimeout> | undefined;

  const sendChanges = () => {
    for (const trip of currentPlans().trips) {
      if (trip.share && isDirty({ ...trip, share: trip.share })) void sync(trip.share.id, onEnded);
    }
  };
  const checkOpenTrip = () => {
    const { trips, activeTripId } = currentPlans();
    const share = trips.find((trip) => trip.id === activeTripId)?.share;
    if (share) void sync(share.id, onEnded);
  };
  const poll = () => {
    clearTimeout(nextPoll);
    const delay = pollDelay(Date.now() - lastActive);
    if (delay === null || document.visibilityState === "hidden") {
      nextPoll = undefined;
      return;
    }
    nextPoll = setTimeout(() => {
      checkOpenTrip();
      poll();
    }, delay);
  };
  const onActivity = () => {
    const wasSlow = pollDelay(Date.now() - lastActive) !== pollDelay(0);
    lastActive = Date.now();
    if (!wasSlow && nextPoll) return;
    // Back after a break: catch up now rather than at the next check.
    checkOpenTrip();
    poll();
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") sendChanges();
    else onActivity();
  };

  const stopListening = onPlansChange(() => {
    clearTimeout(timer);
    timer = setTimeout(sendChanges, SEND_DELAY);
  });
  for (const event of ACTIVITY) window.addEventListener(event, onActivity, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", sendChanges);
  sendChanges();
  onActivity();

  return () => {
    stopListening();
    clearTimeout(timer);
    clearTimeout(nextPoll);
    for (const event of ACTIVITY) window.removeEventListener(event, onActivity);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", sendChanges);
  };
}
