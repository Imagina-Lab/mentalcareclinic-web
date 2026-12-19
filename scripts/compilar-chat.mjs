import { copyFile } from "node:fs/promises";

await copyFile("src/scripts/chat.ts", "public/chat-inicio.js");
