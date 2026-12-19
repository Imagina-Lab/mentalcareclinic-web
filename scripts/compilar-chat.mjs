import { build } from "esbuild";

await build({
  entryPoints: ["src/scripts/chat.ts"],
  outfile: "public/chat-inicio.js",
  bundle: true,
  format: "esm",
  target: "es2022",
  logLevel: "silent",
});
