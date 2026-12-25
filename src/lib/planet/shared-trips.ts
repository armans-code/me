import "server-only";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import type { TripDoc } from "./types";

export type SharedTrip = { version: number; doc: TripDoc };
export type LoadResult =
  | ({ status: "ok" } & SharedTrip)
  | { status: "same" | "missing" | "limited" };
export type SaveResult =
  | { status: "saved"; version: number }
  | ({ status: "conflict" } & SharedTrip)
  | { status: "missing" | "limited" | "full" };
export type Preview = { name: string; days: number; stops: number };

type Storage = {
  /** `known` is the version the browser already has. */
  load: (id: string, known: number | null, visitor: string) => Promise<LoadResult>;
  /** Writes only on top of `version`. Version 0 creates the trip. */
  save: (
    id: string,
    doc: TripDoc,
    version: number,
    owner: string,
    visitor: string,
  ) => Promise<SaveResult>;
  preview: (id: string) => Promise<Preview | null>;
  remove: (id: string, owner: string) => Promise<boolean>;
};

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

/** The functions, and every limit on them, are in db/planet.sql. */
function postgres(url: string): Storage {
  const sql = neon(url, { fetchOptions: { signal: AbortSignal.timeout(10_000) } });
  return {
    async load(id, known, visitor) {
      const [row] = await sql`select * from planet_load(${id}, ${known}, ${visitor})`;
      return row as LoadResult;
    },
    async save(id, doc, version, owner, visitor) {
      const [row] = await sql`
        select * from planet_save(
          ${id}, ${JSON.stringify(doc)}::jsonb, ${version}, ${owner}, ${visitor}
        )`;
      return row as SaveResult;
    },
    async preview(id) {
      const [row] = await sql`select * from planet_preview(${id})`;
      return (row as Preview | undefined) ?? null;
    },
    async remove(id, owner) {
      const [row] = await sql`select planet_delete(${id}, ${owner}) as removed`;
      return row.removed === true;
    },
  };
}

/**
 * Lets sharing work on `pnpm dev` with no database. Reads and writes are
 * synchronous, so a save can't interleave with another one.
 */
const FOLDER = path.join(/* turbopackIgnore: true */ process.cwd(), ".data", "planet");
const fileOf = (id: string) => path.join(FOLDER, `${id}.json`);
const readTrip = (id: string): (SharedTrip & { owner: string }) | null => {
  try {
    return JSON.parse(readFileSync(fileOf(id), "utf8"));
  } catch {
    return null;
  }
};
const files: Storage = {
  async load(id, known) {
    const trip = readTrip(id);
    if (!trip) return { status: "missing" };
    if (trip.version === known) return { status: "same" };
    return { status: "ok", version: trip.version, doc: trip.doc };
  },
  async save(id, doc, version, owner) {
    const trip = readTrip(id);
    if (!trip && version > 0) return { status: "missing" };
    if (trip && trip.version !== version) {
      return { status: "conflict", version: trip.version, doc: trip.doc };
    }
    mkdirSync(FOLDER, { recursive: true });
    const next = { version: version + 1, doc, owner: trip?.owner ?? owner };
    writeFileSync(fileOf(id), JSON.stringify(next));
    return { status: "saved", version: next.version };
  },
  async preview(id) {
    const doc = readTrip(id)?.doc;
    if (!doc) return null;
    const stops = doc.days.reduce((sum, day) => sum + day.stops.length, 0);
    return { name: doc.name, days: doc.days.length, stops };
  },
  async remove(id, owner) {
    if (readTrip(id)?.owner !== owner) return false;
    rmSync(fileOf(id));
    return true;
  },
};

function storage(): Storage {
  const url = process.env.PLANET_DATABASE_URL;
  if (url) return postgres(url);
  if (process.env.NODE_ENV === "development") return files;
  throw new Error("Sharing needs PLANET_DATABASE_URL: see db/planet.sql");
}

export const loadTrip = (id: string, known: number | null, visitor: string) =>
  storage().load(id, known, visitor);
export const saveTrip = (
  id: string,
  doc: TripDoc,
  version: number,
  ownerKey: string,
  visitor: string,
) => storage().save(id, doc, version, hash(ownerKey), visitor);
export const previewTrip = async (id: string) => storage().preview(id);
export const removeTrip = (id: string, ownerKey: string) => storage().remove(id, hash(ownerKey));
