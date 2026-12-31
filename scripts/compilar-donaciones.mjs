import { spawnSync } from "node:child_process";
import { copyFile } from "node:fs/promises";

await copyFile("src/scripts/donaciones.js", "public/donaciones.js");

const revision = spawnSync(process.execPath, ["--check", "public/donaciones.js"], { encoding: "utf8" });
if (revision.status !== 0) {
  console.error(revision.stderr || "public/donaciones.js no es JavaScript válido.");
  process.exit(revision.status ?? 1);
}
