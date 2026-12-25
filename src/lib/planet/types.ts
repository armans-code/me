export type LatLon = { lat: number; lon: number };

export type Mode = "walk" | "bike" | "drive";

export type Category =
  | "food"
  | "coffee"
  | "bar"
  | "sight"
  | "museum"
  | "park"
  | "shop"
  | "stay"
  | "transit"
  | "place";

export type Place = LatLon & {
  name: string;
  address?: string;
  category: Category;
  website?: string;
  hours?: string;
};

/** A stop only needs a title. Everything else is optional. */
export type Stop = {
  id: string;
  title: string;
  /** Minutes after midnight. */
  time?: number;
  /** Minutes spent here. */
  duration?: number;
  place?: Place;
  note?: string;
  /** How you get here. Unset means "pick something sensible for the distance". */
  mode?: Mode;
};

export type Day = { id: string; stops: Stop[] };

/** The part of a trip that everyone with the link sees. */
export type TripDoc = {
  name: string;
  center?: LatLon & { zoom: number };
  /** yyyy-mm-dd of the first day. */
  startDate?: string;
  days: Day[];
};

/** Kept next to the trip so its text, version and last synced copy never drift. */
export type Share = {
  /** Unguessable. Whoever has it can view and edit the trip. */
  id: string;
  /** Only in the browser that shared the trip. Needed to turn the link off. */
  ownerKey?: string;
  version: number;
  /** The trip as it was at `version`: what both sides' edits are compared with. */
  base: TripDoc;
};

export type Trip = TripDoc & { id: string; share?: Share };

export type Plans = { trips: Trip[]; activeTripId: string | null };
