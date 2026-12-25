import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { decodificar } from "../decodificar.mjs";

const EXTENSIONES = new Set([".html", ".js", ".xml", ".txt"]);
const FRASE_AVISO = "evaluaciones psiquiatricas, psicologicas y medicas";

export function plano(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function textosWa(cuerpo) {
  const textos = [];
  for (const coincidencia of cuerpo.matchAll(/https:\/\/wa\.me\/\d+\?text=([^"'&\s]+)/g)) {
    try {
      textos.push(decodeURIComponent(coincidencia[1]));
    } catch {
      textos.push(coincidencia[1]);
    }
  }
  return textos;
}

function rutaDe(raiz, archivo) {
  const rel = path.relative(raiz, archivo).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel === "404.html") return "/404";
  if (rel.endsWith("/index.html")) return `/${rel.slice(0, -"/index.html".length)}`;
  if (rel.endsWith(".html")) return `/${rel.slice(0, -".html".length)}`;
  return rel;
}

export function fallasDeTerminos(archivos) {
  const fallas = [];
  for (const { ruta, cuerpo } of archivos) {
    const piezas = [cuerpo, ...textosWa(cuerpo)];
    const unido = plano(piezas.map((pieza) => decodificar(pieza)).join("\n"));
    let revisable = unido;
    if (ruta === "/avisodeprivacidad") {
      revisable = revisable.replaceAll(FRASE_AVISO, " ");
    }
    if (ruta === "/consulta-externa") {
      revisable = revisable.replace(/psiquiatric[oa]s?/g, " ");
    }
    if (ruta === "/publicaciones/2026-12") {
      revisable = revisable.replaceAll("hospitales psiquiatricos mexicanos", " ");
      revisable = revisable.replaceAll("hospitalizaciones psiquiatricas prolongadas", " ");
    }
    if (/psiquiatric[oa]s?/.test(revisable)) {
      fallas.push(`${ruta ?? "archivo"}: aparece un término prohibido de psiquiatría adjetiva`);
    }
    if (unido.includes("adolescentes mayores de 15")) {
      fallas.push(`${ruta ?? "archivo"}: aparece «adolescentes mayores de 15»`);
    }
    if (/mayores de 15 a[nñ]os/.test(unido)) {
      fallas.push(`${ruta ?? "archivo"}: aparece «mayores de 15 años»`);
    }
    const digitos = unido.replace(/\D/g, "");
    if (digitos.includes("9611863787") || unido.includes("9611863787")) {
      fallas.push(`${ruta ?? "archivo"}: aparece 9611863787`);
    }
  }
  return fallas;
}

async function walk(dir) {
  const entradas = await readdir(dir, { withFileTypes: true });
  const archivos = [];
  for (const entrada of entradas) {
    const completo = path.join(dir, entrada.name);
    if (entrada.isDirectory()) archivos.push(...(await walk(completo)));
    else archivos.push(completo);
  }
  return archivos;
}

async function main() {
  const raiz = path.resolve("dist");
  const archivos = [];
  for (const archivo of await walk(raiz)) {
    if (!EXTENSIONES.has(path.extname(archivo))) continue;
    archivos.push({
      ruta: rutaDe(raiz, archivo),
      cuerpo: await readFile(archivo, "utf8"),
    });
  }
  const fallas = fallasDeTerminos(archivos);
  if (fallas.length) {
    console.error(`Términos prohibidos (${fallas.length}):`);
    for (const falla of fallas) console.error(`- ${falla}`);
    process.exit(1);
  }
  console.log("Términos prohibidos ausentes en dist.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
