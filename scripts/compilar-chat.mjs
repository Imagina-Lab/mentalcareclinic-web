import { copyFile } from "node:fs/promises";

await copyFile("src/scripts/chat.js", "public/chat-inicio.js");
