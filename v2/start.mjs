import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
if (!existsSync("node_modules/pdfkit"))
  execSync("npm ci --omit=dev --no-fund --no-audit", { stdio: "inherit" });
await import("./server.mjs");
