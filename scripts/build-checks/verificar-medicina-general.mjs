import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Frase que Legal pidió retirar. La búsqueda ignora mayúsculas y acentos. */
export const FRASE = "medicina general";

const FRASE_PLANA = /medicina\s+general/;

export function plano(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function contieneMedicinaGeneral(texto) {
  return FRASE_PLANA.test(plano(texto));
}

function bloquesJsonLd(html) {
  return [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map(
    (coincidencia) => {
      const crudo = coincidencia[1];
      try {
        return JSON.stringify(JSON.parse(crudo));
      } catch {
        return crudo;
      }
    },
  );
}

function sinJsonLd(html) {
  return html.replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, "");
}

/**
 * @param {{ ruta?: string | null, cuerpo: string }[]} archivos
 * @returns {string[]}
 */
export function revisarMedicinaGeneral(archivos) {
  const fallas = [];
  for (const archivo of archivos) {
    const donde = archivo.ruta ?? "archivo";
    const cuerpo = archivo.cuerpo ?? "";
    if (contieneMedicinaGeneral(sinJsonLd(cuerpo))) {
      fallas.push(`${donde}: aparece «${FRASE}»`);
    }
    if (bloquesJsonLd(cuerpo).some((bloque) => contieneMedicinaGeneral(bloque))) {
      fallas.push(`${donde}: aparece «${FRASE}» en el JSON-LD`);
    }
  }
  return fallas;
}

function rutaDe(raiz, archivo) {
  const rel = path.relative(raiz, archivo).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel === "404.html") return "/404";
  if (rel.endsWith("/index.html")) return `/${rel.slice(0, -"/index.html".length)}`;
  if (rel.endsWith(".html")) return `/${rel.slice(0, -".html".length)}`;
  return rel;
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

async function main() {
  const raiz = path.resolve("dist");
  const archivos = [];
  for (const archivo of await walk(raiz)) {
    if (path.extname(archivo) !== ".html") continue;
    archivos.push({ ruta: rutaDe(raiz, archivo), cuerpo: await readFile(archivo, "utf8") });
  }
  if (!archivos.length) {
    console.error("No hay páginas HTML en dist.");
    process.exit(1);
  }
  const fallas = revisarMedicinaGeneral(archivos);
  if (fallas.length) {
    console.error(`Medicina general (${fallas.length}):`);
    for (const falla of fallas) console.error(`- ${falla}`);
    process.exit(1);
  }
  console.log(`«${FRASE}» no aparece en ${archivos.length} páginas HTML ni en su JSON-LD.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
