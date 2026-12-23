// Run explicitly from the project directory with POSTGRES_URL, GB_URL and CRON_SECRET.
// Start with empty production tables.
import { database } from "../cloud.mjs";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
const { GB_URL, CRON_SECRET } = process.env;
if (
  !/^https:\/\/[a-z0-9.-]+$/.test(GB_URL || "") ||
  !CRON_SECRET ||
  CRON_SECRET.length < 32
)
  throw Error(
    "Set GB_URL to the production origin and provide a strong CRON_SECRET",
  );
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "boots-seed-"));
const pool = database();
try {
  const child = spawn(process.execPath, ["server.mjs"], {
    env: {
      GB_PORT: "0",
      GB_DATA: temp,
      PATH: process.env.PATH,
      TZ: "Asia/Kolkata",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("Seed process stopped");
      }),
    ]);
  } finally {
    child.kill();
  }
  const local = new DatabaseSync(path.join(temp, "academy.sqlite"));
  const state = JSON.parse(
    local.prepare("select data from academy where id=1").get().data,
  );
  local.close();
  if (state.users.length !== 0) throw Error("Expected an empty database");
  await pool.query(fs.readFileSync("schema.sql", "utf8"));
  await pool.query(
    "insert into boots.live(id,data) values(1,$1) on conflict do nothing",
    [state],
  );
  await pool.query(
    "select vault.create_secret($1,'gb_cron') where not exists(select from vault.decrypted_secrets where name='gb_cron')",
    [CRON_SECRET],
  );
  const command = `select net.http_get(url:='${GB_URL}/api/jobs',headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='gb_cron')),timeout_milliseconds:=50000)`;
  await pool.query("select cron.schedule('boots-minute','* * * * *',$1)", [
    command,
  ]);
  console.log(
    "Database initialized. Check for an HTTP 200 in net._http_response after one minute.",
  );
} finally {
  await pool.end();
  fs.rmSync(temp, { recursive: true, force: true });
}
