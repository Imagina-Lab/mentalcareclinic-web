import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { decodificar } from "../decodificar.mjs";

const PERMITIDO = "info@mentalcareclinic.com";
const CORREO = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const TEXTO = new Set([".astro", ".css", ".html", ".js", ".json", ".md", ".mjs", ".svg", ".ts", ".txt", ".xml"]);

export function correosAjenos(texto) {
  const plano = decodificar(texto).replace(/<wbr\s*\/?>/gi, "").replace(/<[^>]*>/g, "");
  const hallados = new Set();
  for (const coincidencia of plano.matchAll(CORREO)) {
    const correo = coincidencia[0].toLowerCase();
    if (correo !== PERMITIDO) hallados.add(correo);
  }
  return [...hallados];
}

async function recorrer(dir) {
  const archivos = [];
  const entradas = await readdir(dir, { withFileTypes: true });
  for (const entrada of entradas) {
    if (entrada.name === "node_modules" || entrada.name === "dist") continue;
    const completo = path.join(dir, entrada.name);
    if (entrada.isDirectory()) archivos.push(...(await recorrer(completo)));
    else if (TEXTO.has(path.extname(entrada.name))) archivos.push(completo);
  }
  return archivos;
}

export async function fallasDeCorreos(raices) {
  const fallas = [];
  for (const raiz of raices) {
    let archivos;
    try {
      const info = await stat(raiz);
      archivos = info.isFile() ? [raiz] : await recorrer(raiz);
    } catch {
      continue;
    }
    for (const archivo of archivos) {
      const texto = await readFile(archivo, "utf8").catch(() => "");
      for (const correo of correosAjenos(texto)) {
        fallas.push(`${path.relative(process.cwd(), archivo)}: ${correo}`);
      }
    }
  }
  return fallas;
}

async function main() {
  const raices = [path.resolve("src"), path.resolve("README.md"), path.resolve(".env.example")];
  try {
    await readFile(path.resolve("dist/index.html"));
    raices.push(path.resolve("dist"));
  } catch {
    /* El chequeo de src también corre antes de que exista dist. */
  }
  const fallas = await fallasDeCorreos(raices);
  if (fallas.length) {
    console.error("Hay correos distintos de info@mentalcareclinic.com:");
    for (const falla of fallas) console.error(`- ${falla}`);
    process.exit(1);
  }
  console.log("El único correo es info@mentalcareclinic.com.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
