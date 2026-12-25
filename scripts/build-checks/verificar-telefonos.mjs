import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { decodificar } from "../decodificar.mjs";

/**
 * «Cerca» de 961 369 2795: la palabra «agendar» (sin distinguir mayúsculas ni acentos)
 * está en el mismo `<a>`, `<p>` o `<button>`, o a 120 caracteres del número.
 * El 961 100 3707 es el número general y puede salir en cualquier página.
 * El 2795 solo en /consulta-externa, en el saludo del chat de / y en el respaldo
 * sin chat de /, siempre cerca de «agendar», y en /publicaciones*.
 * No se publica en /avisodeprivacidad.
 * Antes de buscar se decodifica el HTML, se quitan las etiquetas y se juntan
 * los dígitos separados por espacios, guiones (también Unicode) o %20.
 * El número local son 10 dígitos, con prefijo 52 o 521 opcional.
 */
export const CERCA = 120;
const LOCALES = new Set(["9611003707", "9613692795", "8009112000"]);
const CONSULTA = "9613692795";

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

function compactar(texto) {
  return texto.replace(/(?<=\d)[^\d\p{L}]+(?=\d)/gu, "");
}

function indiceEnOriginal(original, compacto, indiceCompacto) {
  const antes = digitos(compacto.slice(0, indiceCompacto)).length;
  let vistos = 0;
  for (let i = 0; i < original.length; i += 1) {
    if (/\d/.test(original[i])) {
      if (vistos === antes) return i;
      vistos += 1;
    }
  }
  return 0;
}

function localesEn(texto) {
  const compacto = compactar(texto);
  const hallados = [];
  for (const coincidencia of compacto.matchAll(/(?<!\d)(?:521|52)?(\d{10})(?!\d)/g)) {
    hallados.push({
      local: coincidencia[1],
      indice: indiceEnOriginal(texto, compacto, coincidencia.index ?? 0),
    });
  }
  return hallados;
}

function atributos(html) {
  const valores = [];
  for (const coincidencia of html.matchAll(/\b(?:href|content)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    valores.push({ valor: coincidencia[1] ?? coincidencia[2] ?? "", indice: coincidencia.index ?? 0 });
  }
  return valores;
}

function rangosDeMarca(html, attr) {
  const rangos = [];
  const apertura = new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*\\b${attr}\\b[^>]*>`, "gi");
  for (const coincidencia of html.matchAll(apertura)) {
    const tag = coincidencia[1].toLowerCase();
    const desde = coincidencia.index ?? 0;
    let cursor = desde + coincidencia[0].length;
    let profundidad = 1;
    const abrir = new RegExp(`<${tag}\\b`, "gi");
    const cerrar = new RegExp(`</${tag}>`, "gi");
    while (profundidad > 0 && cursor < html.length) {
      abrir.lastIndex = cursor;
      cerrar.lastIndex = cursor;
      const siguienteAbrir = abrir.exec(html);
      const siguienteCerrar = cerrar.exec(html);
      if (!siguienteCerrar) break;
      if (siguienteAbrir && siguienteAbrir.index < siguienteCerrar.index) {
        profundidad += 1;
        cursor = siguienteAbrir.index + siguienteAbrir[0].length;
      } else {
        profundidad -= 1;
        cursor = siguienteCerrar.index + siguienteCerrar[0].length;
      }
    }
    rangos.push([desde, cursor]);
  }
  return rangos;
}

function dentroDeRangos(rangos, indice) {
  return rangos.some(([desde, hasta]) => indice >= desde && indice < hasta);
}

function consultaPermitidaEnInicio(html, indice) {
  const rangos = [...rangosDeMarca(html, "data-chat-saludo"), ...rangosDeMarca(html, "data-chat-respaldo")];
  return dentroDeRangos(rangos, indice);
}

function juzgar(ruta, local, contexto, indice) {
  if (!LOCALES.has(local)) return `${ruta ?? "archivo"}: teléfono no permitido «${local}»`;
  if (local !== CONSULTA) return "";
  if (ruta === "/avisodeprivacidad") return `${ruta}: 961 369 2795 no se publica en el aviso`;
  if (ruta === "/consulta-externa") {
    if (!cercaDeAgendar(contexto, indice)) return `${ruta}: 961 369 2795 sin «agendar» cerca`;
    return "";
  }
  if (typeof ruta === "string" && (ruta === "/publicaciones" || ruta.startsWith("/publicaciones/"))) {
    return "";
  }
  if (ruta === "/") {
    if (!cercaDeAgendar(contexto, indice)) return `${ruta}: 961 369 2795 sin «agendar» cerca`;
    return "";
  }
  return `${ruta ?? "archivo"}: 961 369 2795 fuera de Consulta Externa`;
}

export function fallasDeTelefonos(archivos) {
  const fallas = [];
  for (const { ruta, cuerpo } of archivos) {
    const decodificado = decodificar(cuerpo);
    const planoHtml = decodificado.replace(/<[^>]*>/g, " ").replace(/\b10\.\d{4,}\/[^\s]+/g, " ");
    const vistos = new Set();
    const candidatos = [
      ...localesEn(planoHtml).map((item) => ({ ...item, contexto: planoHtml })),
      ...atributos(decodificado).flatMap((atributo) =>
        localesEn(atributo.valor.replace(/\b10\.\d{4,}\/[^\s]+/g, " ").replace(/bmj-\d{4}-\d+/gi, " ")).map(
          (item) => ({
            local: item.local,
            indice: atributo.indice,
            contexto: decodificado,
          }),
        ),
      ),
    ];
    for (const candidato of candidatos) {
      const clave = `${ruta ?? ""}:${candidato.local}:${candidato.indice}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      const falla = juzgar(ruta, candidato.local, candidato.contexto, candidato.indice);
      if (falla) fallas.push(falla);
    }
    if (ruta === "/") {
      const compacto = compactar(decodificado);
      for (const coincidencia of compacto.matchAll(/(?<!\d)(?:521|52)?9613692795(?!\d)/g)) {
        const indice = indiceEnOriginal(decodificado, compacto, coincidencia.index ?? 0);
        if (!consultaPermitidaEnInicio(decodificado, indice)) {
          fallas.push("/: 961 369 2795 solo se permite dentro del saludo del chat o del respaldo");
        }
      }
    }
  }
  return fallas;
}

const MARCA = /\bclinica[\s\u00a0._-]*a\.?t\b/;

export function textoDeMarca(cuerpo) {
  return plano(decodificar(cuerpo).replace(/<[^>]*>/g, " "));
}

export function fallasDeMarca(archivos) {
  const fallas = [];
  for (const { ruta, cuerpo } of archivos) {
    const marca = textoDeMarca(cuerpo);
    if (marca.includes("clinicaat.com")) {
      fallas.push(`${ruta ?? "archivo"}: aparece clinicaat.com`);
    }
    const sinDominio = marca.replace(/clinicaat\.com/g, "");
    if (MARCA.test(sinDominio)) {
      fallas.push(`${ruta ?? "archivo"}: «Clínica AT» no se publica`);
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
