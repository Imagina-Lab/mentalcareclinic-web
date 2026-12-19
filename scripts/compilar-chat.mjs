import { spawnSync } from "node:child_process";
import { copyFile } from "node:fs/promises";

await copyFile("src/scripts/chat.js", "public/chat-inicio.js");

const revision = spawnSync(process.execPath, ["--check", "public/chat-inicio.js"], { encoding: "utf8" });
if (revision.status !== 0) {
  console.error(revision.stderr || "public/chat-inicio.js no es JavaScript válido.");
  process.exit(revision.status ?? 1);
}
