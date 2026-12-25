import { loadTrip, removeTrip, saveTrip } from "@/lib/planet/shared-trips";
import { parseTripDoc, SHARE_ID } from "@/lib/planet/trip-doc";
import { visitorOf } from "@/lib/planet/visitor";

/** A long trip is about 30 kB. The database has its own, slightly larger cap. */
const MAX_BYTES = 200_000;
const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export const maxDuration = 15;

type Context = { params: Promise<{ id: string }> };

const reply = (status: number, body?: object) =>
  body
    ? Response.json(body, { status, headers: HEADERS })
    : new Response(null, { status, headers: HEADERS });

const visitor = (request: Request) =>
  visitorOf(request.headers, process.env.PLANET_DATABASE_URL ?? "local");

const tooBig = (request: Request) => Number(request.headers.get("content-length")) > MAX_BYTES;

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) return null;
  try {
    const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function failed(error: unknown) {
  // Only the message: the error itself can carry the trip that was being saved.
  console.error("Shared trip request failed:", error instanceof Error ? error.message : "unknown");
  return reply(503);
}

/** 204 when `?version` is still the latest, so polling costs almost nothing. */
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!SHARE_ID.test(id)) return reply(404);
  const known = new URL(request.url).searchParams.get("version") ?? "";
  try {
    const result = await loadTrip(
      id,
      /^\d{1,9}$/.test(known) ? Number(known) : null,
      visitor(request),
    );
    if (result.status === "ok") return reply(200, { version: result.version, doc: result.doc });
    if (result.status === "same") return reply(204);
    return reply(result.status === "missing" ? 404 : 429);
  } catch (error) {
    return failed(error);
  }
}

/** Saves on top of `version`. 409 returns what's there now, ready to merge. */
export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  if (!SHARE_ID.test(id)) return reply(404);
  if (tooBig(request)) return reply(413);
  const body = await readBody(request);
  const doc = parseTripDoc(body?.doc);
  const version = body?.version;
  if (
    !doc ||
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 0 ||
    version > 1e9
  ) {
    return reply(400);
  }
  const ownerKey = typeof body?.ownerKey === "string" ? body.ownerKey : "";
  if (version === 0 && !SHARE_ID.test(ownerKey)) return reply(400);
  try {
    const result = await saveTrip(id, doc, version, ownerKey, visitor(request));
    if (result.status === "saved") return reply(200, { version: result.version });
    if (result.status === "conflict") {
      return reply(409, { version: result.version, doc: result.doc });
    }
    if (result.status === "missing") return reply(404);
    return reply(result.status === "full" ? 507 : 429);
  } catch (error) {
    return failed(error);
  }
}

/** Turns the link off. Only the browser that shared the trip has the key. */
export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  if (!SHARE_ID.test(id)) return reply(404);
  if (tooBig(request)) return reply(413);
  const ownerKey = (await readBody(request))?.ownerKey;
  if (typeof ownerKey !== "string") return reply(404);
  try {
    return reply((await removeTrip(id, ownerKey)) ? 204 : 404);
  } catch (error) {
    return failed(error);
  }
}
