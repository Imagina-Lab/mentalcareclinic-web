import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MARCADOR_DOBLE = /__[A-Z0-9_]+__/g;
const MARCADOR_RESEND = "{{{RESEND_UNSUBSCRIBE_URL}}}";
const MARCADORES_RESEND = /\{\{\{[^}]+\}\}\}/g;

function argumento(nombre, argv = process.argv) {
  const indice = argv.indexOf(nombre);
  if (indice === -1) return "";
  return String(argv[indice + 1] ?? "").trim();
}

function exigirHttps(nombre, valor) {
  if (!valor) throw new Error(`Falta ${nombre}.`);
  let url;
  try {
    url = new URL(valor);
  } catch {
    throw new Error(`${nombre} no es una URL absoluta.`);
  }
  if (url.protocol !== "https:") throw new Error(`${nombre} debe ser HTTPS.`);
  return url.toString().replace(/\/$/, "");
}

function exigirBaja(valor) {
  const baja = String(valor ?? "").trim();
  if (!baja) throw new Error("La copia de revisión necesita la URL de baja.");
  if (!baja.startsWith("https://")) {
    throw new Error("baja debe comenzar con https://.");
  }
  if (/[\s"'<>]/.test(baja)) {
    throw new Error("baja no puede incluir espacios ni caracteres HTML.");
  }
  return exigirHttps("baja", baja);
}

export function escapeHtml(texto) {
  return String(texto)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function marcadoresPendientes(texto, { conservarResend = false } = {}) {
  const dobles = [...texto.matchAll(MARCADOR_DOBLE)].map((item) => item[0]);
  const resend = [...texto.matchAll(MARCADORES_RESEND)].map((item) => item[0]);
  const residuales = [...dobles];
  for (const marca of resend) {
    if (conservarResend && marca === MARCADOR_RESEND) continue;
    residuales.push(marca);
  }
  return residuales;
}

export function resolverPlantilla(plantilla, valores, { modo }) {
  let salida = plantilla;
  salida = salida.replaceAll("__LOGO_HTTPS__", valores.logo);
  salida = salida.replaceAll("__EDICION_HTTPS__", valores.edicion);
  salida = salida.replaceAll("__AVISO_HTTPS__", valores.aviso);
  if (modo === "revision") {
    salida = salida.replaceAll(MARCADOR_RESEND, valores.baja);
  }
  const pendientes = marcadoresPendientes(salida, { conservarResend: modo === "broadcast" });
  if (pendientes.length) {
    throw new Error(`Quedaron marcadores sin resolver: ${pendientes.join(", ")}`);
  }
  if (modo === "broadcast" && !salida.includes(MARCADOR_RESEND)) {
    throw new Error("El modo broadcast debe conservar {{{RESEND_UNSUBSCRIBE_URL}}}.");
  }
  return salida;
}

export async function generarCorreo(opciones = {}) {
  const raiz = opciones.raiz ?? process.cwd();
  const modo = opciones.modo ?? "revision";
  if (modo !== "revision" && modo !== "broadcast") {
    throw new Error("El modo debe ser revision o broadcast.");
  }

  const rutaJson = path.resolve(raiz, opciones.json ?? "src/data/boletin/2026-12.json");
  const json = JSON.parse(await readFile(rutaJson, "utf8"));
  if (json?.esquema !== "mcc-boletin-edicion/v1") {
    throw new Error("El JSON de edición no tiene el esquema mcc-boletin-edicion/v1.");
  }

  const html = await readFile(path.resolve(raiz, "emails/boletin/correo-resend.html"), "utf8");
  const txt = await readFile(path.resolve(raiz, "emails/boletin/correo-resend.txt"), "utf8");
  if (!html.includes("max-width:600px") || !html.includes('width="600"')) {
    throw new Error("La plantilla HTML debe medir 600 px.");
  }

  const valores = {
    logo: exigirHttps("logo", opciones.logo),
    edicion: exigirHttps("edicion", opciones.edicion),
    aviso: exigirHttps("aviso", opciones.aviso),
    baja: modo === "revision" ? exigirBaja(opciones.baja) : String(opciones.baja ?? "").trim(),
  };
  const valoresHtml = {
    logo: escapeHtml(valores.logo),
    edicion: escapeHtml(valores.edicion),
    aviso: escapeHtml(valores.aviso),
    baja: escapeHtml(valores.baja),
  };

  const htmlResuelto = resolverPlantilla(html, valoresHtml, { modo });
  const txtResuelto = resolverPlantilla(txt, valores, { modo });

  const salidaDir = path.resolve(raiz, opciones.salida ?? "emails/boletin/salida");
  await mkdir(salidaDir, { recursive: true });
  const htmlOut = path.join(salidaDir, modo === "revision" ? "correo-revision.html" : "correo-broadcast.html");
  const txtOut = path.join(salidaDir, modo === "revision" ? "correo-revision.txt" : "correo-broadcast.txt");
  await writeFile(htmlOut, htmlResuelto);
  await writeFile(txtOut, txtResuelto);
  return { html: htmlResuelto, txt: txtResuelto, htmlOut, txtOut, asunto: json?.correo?.asunto ?? "" };
}

async function main() {
  const modo = argumento("--modo") || "revision";
  await generarCorreo({
    modo,
    json: argumento("--json") || undefined,
    logo: argumento("--logo"),
    edicion: argumento("--edicion"),
    aviso: argumento("--aviso"),
    baja: argumento("--baja"),
    salida: argumento("--salida") || undefined,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
