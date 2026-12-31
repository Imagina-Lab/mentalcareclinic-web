import { spawnSync } from "node:child_process";
import { copyFile } from "node:fs/promises";

await copyFile("src/scripts/boletin.js", "public/boletin.js");

const revision = spawnSync(process.execPath, ["--check", "public/boletin.js"], { encoding: "utf8" });
if (revision.status !== 0) {
  console.error(revision.stderr || "public/boletin.js no es JavaScript válido.");
  process.exit(revision.status ?? 1);
}
