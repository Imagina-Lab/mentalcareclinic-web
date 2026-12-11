import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * «Cerca» de 961 369 2795: la palabra «agendar» (sin distinguir mayúsculas ni acentos)
 * está en el mismo `<a>`, `<p>` o `<button>`, o a 120 caracteres del número.
 * El 961 100 3707 es el número general y puede salir en cualquier página.
 * El 2795 solo en /consulta-externa y solo si está cerca de «agendar».
 */
export const CERCA = 120;
const PERMITIDOS = new Set(["9611003707", "529611003707", "9613692795", "529613692795"]);
const BUSCA = [
  /tel:\+?[\d][\d\s().-]{8,}/gi,
  /wa\.me\/\d+/gi,
  /\+52[\s.-]*\d[\d\s().-]{8,}/gi,
  /\b961[\s.-]*\d{3}[\s.-]*\d{4}\b/g,
];

export function plano(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function digitos(token) {
  return token.replace(/\D/g, "");
}

function elemento(texto, indice) {
  const marcas = ["<a", "<p", "<button"];
  let inicio = -1;
  for (const marca of marcas) {
    const candidato = texto.lastIndexOf(marca, indice);
    if (candidato > inicio) inicio = candidato;
  }
  if (inicio < 0) return "";
  const nombre = texto.slice(inicio + 1, inicio + 8).match(/^[a-z]+/i)?.[0] ?? "";
  const fin = texto.indexOf(`</${nombre}>`, indice);
  if (fin < 0) return texto.slice(inicio, indice + CERCA);
  return texto.slice(inicio, fin);
}

export function cercaDeAgendar(texto, indice) {
  const ventana = texto.slice(Math.max(0, indice - CERCA), indice + CERCA);
  if (plano(ventana).includes("agendar")) return true;
  return plano(elemento(texto, indice)).includes("agendar");
}

export function fallasDeTelefonos(archivos) {
  const fallas = [];
  for (const { ruta, cuerpo } of archivos) {
    const vistos = new Set();
    for (const patron of BUSCA) {
      patron.lastIndex = 0;
      for (const coincidencia of cuerpo.matchAll(patron)) {
        const crudo = coincidencia[0];
        const numero = digitos(crudo);
        if (numero.length < 10) continue;
        const clave = `${ruta ?? ""}:${coincidencia.index}:${numero}`;
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        if (!PERMITIDOS.has(numero)) {
          fallas.push(`${ruta ?? "archivo"}: teléfono no permitido «${crudo.trim()}»`);
          continue;
        }
        const esConsulta = numero.endsWith("3692795");
        if (!esConsulta) continue;
        if (ruta !== "/consulta-externa") {
          fallas.push(`${ruta ?? "archivo"}: 961 369 2795 fuera de Consulta Externa`);
          continue;
        }
        if (!cercaDeAgendar(cuerpo, coincidencia.index ?? 0)) {
          fallas.push(`${ruta}: 961 369 2795 sin «agendar» cerca`);
        }
      }
    }
  }
  return fallas;
}

export function fallasDeMarca(archivos) {
  const fallas = [];
  for (const { ruta, cuerpo } of archivos) {
    if (/clinicaat\.com/i.test(cuerpo)) {
      fallas.push(`${ruta ?? "archivo"}: aparece clinicaat.com`);
    }
    const sinDominio = plano(cuerpo).replace(/clinicaat\.com/g, "");
    if (ruta !== "/historia" && /clinica\s*at/.test(sinDominio)) {
      fallas.push(`${ruta ?? "archivo"}: «Clínica AT» fuera de /historia`);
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
  const texto = new Set([".html", ".txt", ".xml", ".js", ".css", ".svg", ".json"]);
  const archivos = [];
  for (const archivo of await walk(raiz)) {
    if (!texto.has(path.extname(archivo))) continue;
    archivos.push({
      ruta: rutaDe(raiz, archivo),
      cuerpo: await readFile(archivo, "utf8"),
    });
  }
  const fallas = [...fallasDeTelefonos(archivos), ...fallasDeMarca(archivos)];
  if (fallas.length) {
    console.error(`Teléfonos o marca (${fallas.length}):`);
    for (const falla of fallas) console.error(`- ${falla}`);
    process.exit(1);
  }
  console.log("Teléfonos y «Clínica AT» publicados solo donde corresponde.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
