import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const schema = readFileSync("db/planet.sql", "utf8");
const idOf = (n: number) => String(n).padStart(22, "a");
const trip = (name = "Trip", note = "") =>
  JSON.stringify({ name, days: [{ id: "d", stops: [{ id: "s", title: "A", note }] }] });

type Row = { status: string; version: number | null; doc: { name: string } | null };

async function save(n: number, version: number, who = "ann", doc = trip()) {
  const { rows } = await db.query<Row>("select * from planet_save($1, $2, $3, $4, $5)", [
    idOf(n), doc, version, "owner", who,
  ]);
  return rows[0];
}
async function load(n: number, known: number | null = null, who = "ann") {
  const { rows } = await db.query<Row>("select * from planet_load($1, $2, $3)", [idOf(n), known, who]);
  return rows[0];
}

beforeEach(async () => {
  await db.exec(schema);
  await db.exec("truncate planet_trips, planet_usage, planet_ended");
});

describe("shared trips in Postgres", () => {
  it("creates, reads and updates a trip", async () => {
    expect(await save(1, 0)).toMatchObject({ status: "saved", version: 1 });
    expect(await load(1)).toMatchObject({ status: "ok", version: 1, doc: { name: "Trip" } });
    expect(await load(1, 1)).toMatchObject({ status: "same", doc: null });
    expect(await save(1, 1, "ben", trip("New"))).toMatchObject({ status: "saved", version: 2 });
    expect(await load(1, 1)).toMatchObject({ status: "ok", version: 2, doc: { name: "New" } });
  });

  it("refuses a stale save and hands back what's there", async () => {
    await save(1, 0);
    await save(1, 1, "ben", trip("Ben's"));
    expect(await save(1, 1)).toMatchObject({ status: "conflict", version: 2, doc: { name: "Ben's" } });
    expect(await save(1, 0)).toMatchObject({ status: "conflict", version: 2 });
  });

  it("doesn't bring back a trip that's gone", async () => {
    expect(await load(9)).toMatchObject({ status: "missing" });
    expect(await save(9, 3)).toMatchObject({ status: "missing" });
  });

  it("only lets the owner delete", async () => {
    await save(1, 0);
    const remove = async (owner: string) =>
      (await db.query<{ ok: boolean }>("select planet_delete($1, $2) ok", [idOf(1), owner])).rows[0].ok;
    expect(await remove("someone else")).toBe(false);
    expect(await remove("owner")).toBe(true);
    expect(await load(1)).toMatchObject({ status: "missing" });
    // Someone who kept the link can't turn it back on.
    expect(await save(1, 0, "ben")).toMatchObject({ status: "missing" });
  });

  it("summarises a trip for link previews", async () => {
    await save(1, 0);
    const { rows } = await db.query("select * from planet_preview($1)", [idOf(1)]);
    expect(rows).toEqual([{ name: "Trip", days: 1, stops: 1 }]);
  });

  it("stops one visitor at 20 new links, without stopping anyone else", async () => {
    for (let n = 0; n < 20; n++) expect((await save(n, 0)).status).toBe("saved");
    expect((await save(20, 0)).status).toBe("limited");
    expect((await load(20)).status).toBe("missing");
    expect((await save(1, 1)).status).toBe("saved");
    expect((await save(20, 0, "ben")).status).toBe("saved");
  });

  it("stops everyone together at 300 new links", async () => {
    await db.exec("insert into planet_usage (visitor, links) values ('everyone', 300)");
    expect((await save(1, 0)).status).toBe("limited");
  });

  it("stops a visitor who moves too much data, but still answers cheap checks", async () => {
    await save(1, 0);
    await db.exec("update planet_usage set bytes = 39999990 where visitor = 'ann'");
    expect((await load(1)).status).toBe("limited");
    expect((await save(1, 1)).status).toBe("limited");
    expect((await save(1, 0)).status).toBe("limited");
    expect((await load(1, 1)).status).toBe("same");
    expect((await load(1, null, "ben")).status).toBe("ok");
  });

  it("starts fresh the next day", async () => {
    await db.exec(
      "insert into planet_usage (day, visitor, links) values (current_date - 1, 'ann', 20), (current_date - 1, 'everyone', 300)",
    );
    expect((await save(1, 0)).status).toBe("saved");
  });

  it("never holds more than 2,000 trips, and makes room from forgotten ones", async () => {
    await db.exec(`insert into planet_trips (id, doc, owner_hash)
      select lpad(n::text, 22, 'b'), '{}', 'x' from generate_series(1, 2000) n`);
    expect((await save(1, 0)).status).toBe("full");
    await db.exec(`update planet_trips set opened_on = current_date - 181
      where id = lpad('7', 22, 'b')`);
    expect((await save(1, 0)).status).toBe("saved");
  });

  it("keeps a trip that's still being opened", async () => {
    await save(1, 0);
    await db.exec("update planet_trips set opened_on = current_date - 179");
    await load(1, 1);
    const { rows } = await db.query("select opened_on = current_date as today from planet_trips");
    expect(rows).toEqual([{ today: true }]);
  });

  it("rejects an oversized trip even if the site lets it through", async () => {
    await expect(save(1, 0, "ann", trip("Big", "x".repeat(250_000)))).rejects.toThrow(/check/);
  });

  it("is closed to every role but the owner", async () => {
    await save(1, 0);
    await db.exec("create role anonymous");
    await db.exec("grant all on planet_trips to anonymous");
    await db.exec(schema);
    await db.exec("set role anonymous");
    try {
      for (const query of [
        "select * from planet_trips",
        "select * from planet_usage",
        "select * from planet_ended",
        `select * from planet_load('${idOf(1)}', null, 'x')`,
        `select planet_delete('${idOf(1)}', 'owner')`,
        `select * from planet_preview('${idOf(1)}')`,
      ]) {
        await expect(db.query(query)).rejects.toThrow(/permission denied/);
      }
    } finally {
      await db.exec("reset role");
    }
  });
});
