import pg from "pg";
import fs from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
export const cloud = process.env.VERCEL === "1" || process.env.GB_CLOUD === "1";
export const context = new AsyncLocalStorage();
let pool;
export function database() {
  if (!pool) {
    const u = new URL(process.env.POSTGRES_URL);
    u.search = "";
    pool = new pg.Pool({
      connectionString: u.href,
      ssl: {
        ca: fs.readFileSync(
          new URL("./supabase-ca.crt", import.meta.url),
          "utf8",
        ),
      },
      max: 4,
      connectionTimeoutMillis: 7000,
      idleTimeoutMillis: 5000,
    });
    pool.on("error", (e) => console.error("Database connection", e.code));
  }
  return pool;
}
export async function readState(req, res, next) {
  try {
    const row = (
      await database().query("select data,revision from boots.live where id=1")
    ).rows[0];
    if (!row) throw Error("Initialize database");
    context.run(
      {
        ...row,
        files: [],
        original: req.path === "/jobs" ? JSON.stringify(row.data) : null,
      },
      next,
    );
  } catch (e) {
    console.error("Read failed", e.code);
    res.status(503).json({ error: "Academy unavailable. Please try again." });
  }
}
// Optimistic writes prevent concurrent invocations from overwriting each other.
export async function persist(beforeCommit) {
  const c = context.getStore(),
    db = await database().connect();
  try {
    await db.query("begin");
    if (beforeCommit) {
      const lock = await db.query(
        "select 1 from boots.live where id=1 and revision=$1 for update",
        [c.revision],
      );
      if (!lock.rowCount) throw Error("Concurrent update");
      try {
        await beforeCommit();
      } catch (err) {
        err.publicMessage = true;
        throw err;
      }
    }
    const result = await db.query(
      "update boots.live set data=$1, revision=revision+1 where id=1 and revision=$2 returning revision",
      [c.data, c.revision],
    );
    if (!result.rowCount) throw Error("Concurrent update");
    for (const [key, data] of c.files)
      await db.query("insert into boots.live_files values($1,$2)", [key, data]);
    await db.query("commit");
    c.revision = result.rows[0].revision;
    c.files = [];
  } catch (e) {
    await db.query("rollback").catch(() => {});
    if (e.publicMessage) throw e;
    throw Error("Another update is in progress. Refresh and retry.");
  } finally {
    db.release();
  }
}

// A calendar edit during SMTP must not erase the mail provider's receipt.
export async function finishDelivery(item) {
  const client = await database().connect();
  try {
    await client.query("begin");
    const { data } = (
      await client.query("select data from boots.live where id=1 for update")
    ).rows[0];
    const row = data.out.find(
      (x) => x.id === item.id && x.claimed === item.claimed,
    );
    if (!row) throw Error("Mail claim expired");
    Object.assign(row, item);
    const { rows } = await client.query(
      "update boots.live set data=$1,revision=revision+1 where id=1 returning revision",
      [data],
    );
    await client.query("commit");
    Object.assign(context.getStore(), { data, revision: rows[0].revision });
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
