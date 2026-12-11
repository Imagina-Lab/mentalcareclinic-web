import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { decodificar } from "../decodificar.mjs";

const PROHIBIDO =
  /\b(?:127(?:\.\d{1,3}){1,3}|0\.0\.0\.0|localhost)\b|\[(?:0{0,4}:){2,7}0{0,3}1\]|\[::1\]/i;

export function contieneHostLocal(texto) {
  return PROHIBIDO.test(decodificar(texto));
}

export async function archivosConHostLocal(raiz) {
  const fallas = [];
  async function recorrer(dir) {
    const entradas = await readdir(dir, { withFileTypes: true });
    for (const entrada of entradas) {
      const completo = path.join(dir, entrada.name);
      if (entrada.isDirectory()) {
        await recorrer(completo);
        continue;
      }
      const texto = (await readFile(completo)).toString("latin1");
      if (contieneHostLocal(texto)) fallas.push(path.relative(raiz, completo));
    }
  }
  await recorrer(raiz);
  return fallas;
}

async function main() {
  const raiz = path.resolve("dist");
  const fallas = await archivosConHostLocal(raiz);
  if (fallas.length) {
    console.error("dist contiene un host local:");
    for (const archivo of fallas) console.error(`- ${archivo}`);
    process.exit(1);
  }
  console.log("dist no contiene 127.x.x.x, 0.0.0.0, [::1] ni localhost.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
