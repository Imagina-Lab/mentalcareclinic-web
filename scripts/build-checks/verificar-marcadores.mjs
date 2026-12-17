import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** HTML, JSON-LD (dentro del HTML), JS, CSS, JSON, XML y TXT. Las imágenes no. */
const EXTENSIONES = new Set([".html", ".js", ".css", ".json", ".xml", ".txt", ".mjs"]);
const LINEA_LARGA = 240;

function expresiones() {
  return [
    /(?:\[|&#0*91;|&#x0*5b;|\\u005b)\s*(?:verificar|borrador|por\s+confirmar|revisar|pendiente)[^\]\n]{0,80}\]?/gi,
    /data-verificar(?:\s*=\s*(?:"[^"]*"|'[^']*'))?/gi,
    /TODO-PUBLICAR/gi,
  ];
}

export function debeDetener(env = process.env) {
  return env.VERCEL_ENV === "production";
}

export function hallazgosEnTexto(texto) {
  const crudos = [];
  for (const expresion of expresiones()) {
    for (const coincidencia of texto.matchAll(expresion)) {
      const indice = coincidencia.index ?? 0;
      crudos.push({
        indice,
        muestra: coincidencia[0].replace(/\s+/g, " ").trim(),
      });
    }
  }
  crudos.sort((a, b) => a.indice - b.indice || a.muestra.localeCompare(b.muestra));
  return crudos.map((item) => {
    const antes = texto.slice(0, item.indice);
    const linea = antes.split("\n").length;
    const inicio = antes.lastIndexOf("\n") + 1;
    const salto = texto.indexOf("\n", item.indice);
    const fin = salto === -1 ? texto.length : salto;
    return { ...item, linea, minificado: fin - inicio > LINEA_LARGA };
  });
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

export async function buscarEnDirectorio(raiz) {
  const hallazgos = [];
  for (const archivo of await walk(raiz)) {
    if (!EXTENSIONES.has(path.extname(archivo).toLowerCase())) continue;
    const texto = await readFile(archivo, "utf8");
    for (const hallazgo of hallazgosEnTexto(texto)) {
      hallazgos.push({ archivo, ...hallazgo });
    }
  }
  return hallazgos;
}

export function lineaDeInforme(hallazgo, raiz = process.cwd()) {
  const relativo = path.relative(raiz, hallazgo.archivo).split(path.sep).join("/");
  const donde = hallazgo.minificado ? `${hallazgo.linea}:offset ${hallazgo.indice}` : String(hallazgo.linea);
  return `${relativo}:${donde}: ${hallazgo.muestra}`;
}

async function main() {
  const raiz = path.resolve("dist");
  let hallazgos;
  try {
    hallazgos = await buscarEnDirectorio(raiz);
  } catch (error) {
    console.error(`No se pudo leer dist para los marcadores de publicación: ${error.message}`);
    process.exit(1);
  }
  if (!hallazgos.length) {
    console.log("Sin marcadores de publicación en dist.");
    return;
  }
  const lineas = hallazgos.map((hallazgo) => lineaDeInforme(hallazgo));
  const encabezado = `Marcadores de publicación (${hallazgos.length}):`;
  if (debeDetener()) {
    console.error(`${encabezado} el build de producción se detiene.`);
    for (const linea of lineas) console.error(`- ${linea}`);
    process.exit(1);
  }
  console.warn(`${encabezado} en producción el build se detendría.`);
  for (const linea of lineas) console.warn(`- ${linea}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
