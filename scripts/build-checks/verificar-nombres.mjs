import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ENLACE = /<(a)\b([^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*)>([\s\S]*?)<\/\1>/gi;

function plano(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function digitos(texto) {
  return texto.replace(/\D/g, "");
}

function localDe(href) {
  let crudo = href;
  try {
    crudo = decodeURIComponent(href);
  } catch {
    /* El href se revisa tal como llegó. */
  }
  const encontrado =
    crudo.match(/wa\.me\/(\d+)/)?.[1] ??
    crudo.match(/[?&]phone=(\d+)/)?.[1] ??
    crudo.match(/tel:\+?(\d+)/)?.[1] ??
    "";
  const coincidencia = encontrado.match(/(?:521|52)?(9\d{9})$/);
  return coincidencia?.[1] ?? "";
}

function visibleDe(interior) {
  return interior
    .replace(/<span\b[^>]*sr-only[^>]*>[\s\S]*?<\/span>/gi, "")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function ariaDe(atributos) {
  const coincidencia = atributos.match(/\baria-label\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return coincidencia ? (coincidencia[1] ?? coincidencia[2] ?? "") : "";
}

export function fallasDeNombres(html) {
  const fallas = [];
  for (const coincidencia of html.matchAll(ENLACE)) {
    const href = coincidencia[3] ?? coincidencia[4] ?? "";
    if (!/wa\.me\/|api\.whatsapp\.com|whatsapp:|tel:/i.test(href)) continue;
    if (/^tel:(911|8009112000)$/.test(href)) continue;
    const visible = visibleDe(coincidencia[5] ?? "");
    const nombre = ariaDe(coincidencia[2] ?? "");
    const donde = visible || href;
    if (!nombre) {
      fallas.push(`falta aria-label en «${donde}»`);
      continue;
    }
    if (!visible || !plano(nombre).includes(plano(visible))) {
      fallas.push(`el nombre «${nombre}» no contiene el texto visible «${visible}»`);
    }
    const local = localDe(href);
    if (!local || !digitos(nombre).includes(local)) {
      fallas.push(`el nombre «${nombre}» no trae el número de ${href}`);
    }
    const visibleEsUnidad = plano(visible).includes("estancia residencial");
    if (local === "9611003707" && !visibleEsUnidad && plano(nombre).includes("estancia residencial")) {
      fallas.push(`el 3707 no debe nombrar Estancia Residencial: «${nombre}»`);
    }
  }
  return fallas;
}

function rutaDe(raiz, archivo) {
  const rel = path.relative(raiz, archivo).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return `/${rel.slice(0, -"/index.html".length)}`;
  return rel;
}

async function walk(dir) {
  const entradas = await readdir(dir, { withFileTypes: true });
  const archivos = [];
  for (const entrada of entradas) {
    const completo = path.join(dir, entrada.name);
    if (entrada.isDirectory()) archivos.push(...(await walk(completo)));
    else if (entrada.name.endsWith(".html")) archivos.push(completo);
  }
  return archivos;
}

async function main() {
  const raiz = path.resolve("dist");
  const fallas = [];
  for (const archivo of await walk(raiz)) {
    const html = await readFile(archivo, "utf8");
    for (const falla of fallasDeNombres(html)) fallas.push(`${rutaDe(raiz, archivo)}: ${falla}`);
  }
  if (fallas.length) {
    console.error(`Nombres accesibles (${fallas.length}):`);
    for (const falla of fallas) console.error(`- ${falla}`);
    process.exit(1);
  }
  console.log("Los tel: y wa.me nombran la acción y su número.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
