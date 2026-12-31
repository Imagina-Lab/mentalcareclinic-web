import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { urlDelSitio } from "../sitio-url.mjs";
import { RUTAS_AVISO_NO_PUBLICADAS } from "./verificar-whatsapp.mjs";

export function rutasDeAvisoEn(texto) {
  return RUTAS_AVISO_NO_PUBLICADAS.filter((ruta) => String(texto ?? "").includes(ruta));
}

function valoresDeCondicion(lista) {
  const valores = [];
  for (const condicion of lista ?? []) {
    if (typeof condicion?.value === "string") valores.push(condicion.value);
  }
  return valores;
}

/** Vercel rechaza `(?i)` y cualquier otro `(?` en `src`, `has` y `missing`. */
export function fallasModificadorEnLinea(rutas) {
  const fallas = [];
  for (const [indice, regla] of (rutas ?? []).entries()) {
    const campos = [];
    if (typeof regla?.src === "string") campos.push(["src", regla.src]);
    for (const valor of valoresDeCondicion(regla?.has)) campos.push(["has.value", valor]);
    for (const valor of valoresDeCondicion(regla?.missing)) campos.push(["missing.value", valor]);
    for (const [campo, valor] of campos) {
      if (valor.includes("(?") ) {
        fallas.push(`routes[${indice}]: ${campo} contiene «(?» (${valor})`);
      }
    }
  }
  return fallas;
}

async function main() {
const root = path.resolve("dist");
const errors = [];

function fail(message) {
  errors.push(message);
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

function resolveInternal(href) {
  const clean = href.split("#")[0].split("?")[0];
  if (!clean || clean === "/") return path.join(root, "index.html");
  const rel = clean.replace(/^\//, "");
  return [path.join(root, rel, "index.html"), path.join(root, rel), path.join(root, `${rel}.html`)];
}

async function exists(file) {
  try {
    const info = await stat(file);
    return info.isFile();
  } catch {
    return false;
  }
}

function rutaDeArchivo(file) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return `/${rel.slice(0, -"/index.html".length)}`;
  if (rel.endsWith(".html")) return `/${rel.slice(0, -".html".length)}`;
  return null;
}

function canonicalDe(ruta) {
  if (ruta === "/") return `${siteUrl}/`;
  return `${siteUrl}${ruta}`;
}

const siteUrl = urlDelSitio();
const indexar =
  process.env.VERCEL_ENV === "production" &&
  (process.env.PUBLIC_INDEXAR ?? "").trim() === "1" &&
  siteUrl === "https://www.mentalcareclinic.com";

const files = (await walk(root)).filter((file) => file.endsWith(".html"));
const htmlFiles = new Map();

for (const file of files) {
  htmlFiles.set(file, await readFile(file, "utf8"));
}

const pageFiles = [];

for (const [file, html] of htmlFiles) {
  const isRedirect = /http-equiv="refresh"/i.test(html) || /<meta http-equiv=.refresh/i.test(html);
  if (isRedirect) {
    const target = html.match(/url=([^"'>\s]+)/i)?.[1];
    if (!target?.startsWith("/")) fail(`${file}: redirección sin destino interno`);
    else {
      const candidates = resolveInternal(target);
      const list = Array.isArray(candidates) ? candidates : [candidates];
      const ok = await Promise.all(list.map((item) => exists(item)));
      if (!ok.some(Boolean)) fail(`${file}: la redirección apunta a ${target}, que no existe`);
    }
    continue;
  }

  pageFiles.push(file);
  const h1 = html.match(/<h1\b/gi) || [];
  if (h1.length !== 1) fail(`${file}: se esperaba un h1 y hay ${h1.length}`);
  if (!html.includes('lang="es-MX"')) fail(`${file}: falta lang="es-MX"`);
  const ruta = rutaDeArchivo(file);
  const esperada = ruta ? canonicalDe(ruta) : "";
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!canonical || canonical !== esperada) {
    fail(`${file}: canónica ${canonical ?? "ausente"}; se esperaba ${esperada}`);
  }
  if (!/<meta name="description" content="[^"]{40,}"/.test(html)) {
    fail(`${file}: falta meta description`);
  }
  if (!html.includes('"@type":"MedicalClinic"')) fail(`${file}: falta JSON-LD MedicalClinic`);
  if (html.includes("MedicalBusiness")) fail(`${file}: JSON-LD no debe incluir MedicalBusiness`);
  if (!html.includes('href="/avisodeprivacidad"')) {
    fail(`${file}: falta el enlace al aviso de privacidad`);
  }
  for (const ruta of rutasDeAvisoEn(html)) {
    fail(`${file}: enlace a una ruta de aviso no publicada (${ruta})`);
  }
  for (const vieja of ["/estabilizacion", "/residencia-puertas-abiertas", "/historia", "/contacto", "/privacidad"]) {
    if (html.includes(`href="${vieja}"`) || html.includes(`href="${vieja}/`)) {
      fail(`${file}: enlaza a la ruta retirada ${vieja}`);
    }
  }
  if (!html.includes('property="og:image:width" content="1200"')) {
    fail(`${file}: falta og:image:width 1200`);
  }
  if (!html.includes('property="og:image:height" content="630"')) {
    fail(`${file}: falta og:image:height 630`);
  }
  const alts = [...html.matchAll(/<img\b[^>]*>/gi)];
  for (const match of alts) {
    const tag = match[0];
    if (!/\balt="[^"]+"/.test(tag)) fail(`${file}: imagen sin alt: ${tag.slice(0, 140)}`);
  }
  const links = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
  for (const link of links) {
    if (link.startsWith("mailto:") || link.startsWith("tel:") || link.startsWith("data:")) continue;
    if (/^https?:\/\//.test(link)) {
      if (link.includes("wa.me/") && !/wa\.me\/52\d+/.test(link)) {
        fail(`${file}: WhatsApp sin 52: ${link}`);
      }
      continue;
    }
    if (link.startsWith("#")) {
      const id = link.slice(1);
      if (id && !html.includes(`id="${id}"`)) fail(`${file}: ancla rota ${link}`);
      continue;
    }
    if (!link.startsWith("/")) continue;
    const hash = link.includes("#") ? link.slice(link.indexOf("#") + 1) : "";
    const candidates = resolveInternal(link);
    const list = Array.isArray(candidates) ? candidates : [candidates];
    const found = [];
    for (const candidate of list) {
      if (await exists(candidate)) found.push(candidate);
    }
    if (!found.length) fail(`${file}: enlace roto ${link}`);
    else if (hash) {
      const targetHtml = htmlFiles.get(found[0]) ?? (await readFile(found[0], "utf8"));
      htmlFiles.set(found[0], targetHtml);
      if (!targetHtml.includes(`id="${hash}"`)) fail(`${file}: ancla rota ${link}`);
    }
  }
}

const forbidden = [
  "autonocimiento",
  "Y debajo:",
  "Más adelante puedes agregar",
  "Esta carpeta es informativa",
  "wa.me/9611003707",
];
const joined = [...htmlFiles.values()].join("\n");
for (const text of forbidden) {
  if (joined.includes(text)) fail(`Aparece texto que debía eliminarse: ${text}`);
}

const textExt = new Set([".html", ".txt", ".xml", ".svg", ".js", ".css", ".json", ".mjs"]);
const distFiles = await walk(root);
for (const file of distFiles) {
  const ext = path.extname(file);
  if (!textExt.has(ext)) continue;
  const body = await readFile(file, "utf8");
  for (const marker of ["[POR CONFIRMAR", "Dato pendiente", "[REVISAR CON ABOGADO", "{{"]) {
    if (body.includes(marker)) fail(`${file}: contiene «${marker}»`);
  }
  if (body.toLowerCase().includes("casa de medio camino")) {
    fail(`${file}: menciona casa de medio camino sin aprobación`);
  }
}
if (joined.includes("Lee la historia")) fail("Quedó el texto «Lee la historia»");
if (joined.includes("El número del predio")) fail("Quedó la nota interna del mapa");
if (joined.includes("facebook.net") || joined.includes("fbq(") || joined.includes("fbevents")) {
  fail("Quedó el píxel de Meta");
}
if (joined.includes('id="consent"') || joined.includes("data-ga4=")) {
  fail("Sin PUBLIC_GA4_ID no debe haber aviso ni identificador de analítica");
}
for (const ruta of rutasDeAvisoEn(joined)) fail(`Quedó un enlace a una ruta de aviso no publicada (${ruta})`);

const ejemplo = await readFile(".env.example", "utf8");
const lineaIndexar = ejemplo.split("\n").find((linea) => linea.startsWith("PUBLIC_INDEXAR="));
if (lineaIndexar !== "PUBLIC_INDEXAR=") {
  fail(`.env.example debe tener PUBLIC_INDEXAR= vacío (llegó ${lineaIndexar ?? "ausente"})`);
}
const vercel = JSON.parse(await readFile("vercel.json", "utf8"));
if ("trailingSlash" in vercel) fail("vercel.json no debe declarar trailingSlash");
if ("redirects" in vercel) fail("vercel.json no debe declarar redirects");
if ("headers" in vercel) fail("vercel.json no debe declarar headers");
const rutasVercel = vercel.routes ?? [];
for (const falla of fallasModificadorEnLinea(rutasVercel)) fail(falla);
const destinosViejos = [
  ["^/[iI][nN][iI][cC][iI][oO]/?$", 301, "/"],
  ["^/[eE][sS][tT][aA][bB][iI][lL][iI][zZ][aA][cC][iI][oO][nN]/?$", 301, "/estancia-residencial"],
  ["^/[rR][eE][sS][iI][dD][eE][nN][cC][iI][aA]-[pP][uU][eE][rR][tT][aA][sS]-[aA][bB][iI][eE][rR][tT][aA][sS]/?$", 301, "/estancia-residencial"],
  ["^/[eE][rR][eE][pP]/?$", 301, "/estancia-residencial"],
  ["^/[eE][rR][pP][aA]/?$", 301, "/estancia-residencial"],
  ["^/[pP][rR][iI][vV][aA][cC][iI][dD][aA][dD]/?$", 301, "/avisodeprivacidad"],
  ["^/[hH][iI][sS][tT][oO][rR][iI][aA]/?$", 302, "/"],
  ["^/[cC][oO][nN][tT][aA][cC][tT][oO]/?$", 302, "/"],
  ["^/[bB][oO][lL][eE][tT][iI][nN]/?$", 301, "/publicaciones"],
  ["^/[bB][oO][lL][eE][tT][iI][nN]/([0-9]{4}-[0-9]{2})/?$", 301, "/publicaciones/$1"],
];
for (const [src, status, destino] of destinosViejos) {
  const regla = rutasVercel.find((item) => item.src === src && item.status === status);
  if (!regla) fail(`Falta la redirección ${status} de ${src}`);
  else if (regla.headers?.Location !== destino) fail(`${src} no apunta a ${destino}`);
  else if (destino !== "/" && !destino.includes("$")) {
    const candidates = resolveInternal(destino);
    const list = Array.isArray(candidates) ? candidates : [candidates];
    const ok = await Promise.all(list.map((item) => exists(item)));
    if (!ok.some(Boolean)) fail(`${src} apunta a ${destino}, que no está en dist`);
  } else if (destino.includes("$1")) {
    const candidates = resolveInternal("/publicaciones/2026-12");
    const list = Array.isArray(candidates) ? candidates : [candidates];
    const ok = await Promise.all(list.map((item) => exists(item)));
    if (!ok.some(Boolean)) fail(`${src} apunta a /publicaciones/2026-12, que no está en dist`);
  }
}
const csps = rutasVercel.map((regla) => regla.headers?.["Content-Security-Policy"]).filter(Boolean);
const csp = csps[0] ?? "";
if (!csps.length || new Set(csps).size !== 1) fail("Las CSP de routes no coinciden entre sí");
if (!csp.includes("script-src") || csp.includes("unsafe-eval") || csp.includes("unsafe-inline")) {
  fail("La CSP de vercel.json no es válida");
}
if (!rutasVercel.some((regla) => regla.handle === "filesystem")) fail("Falta handle filesystem");
const regla404 = rutasVercel.at(-1);
if (regla404?.status !== 404 || regla404?.dest !== "/404.html") {
  fail("La regla final debe responder 404 con /404.html");
}

const fuenteSitio = await readFile("src/config/site.ts", "utf8");
const bloqueRutas = fuenteSitio.match(/export const rutasPublicas = \[([\s\S]*?)\] as const/);
const rutasPublicas = bloqueRutas ? [...bloqueRutas[1].matchAll(/"([^"]+)"/g)].map((coincidencia) => coincidencia[1]) : [];
if (!rutasPublicas.length) fail("No se pudieron leer rutasPublicas de src/config/site.ts");

const sitemapPath = path.join(root, "sitemap.xml");
if (!(await exists(sitemapPath))) fail("Falta dist/sitemap.xml");
else {
  const sitemap = await readFile(sitemapPath, "utf8");
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  if (locs.length !== rutasPublicas.length) {
    fail(`sitemap.xml tiene ${locs.length} URLs; rutasPublicas tiene ${rutasPublicas.length}`);
  }
  if (!sitemap.includes("/avisodeprivacidad")) fail("sitemap no incluye /avisodeprivacidad");
  for (const ruta of rutasDeAvisoEn(sitemap)) fail(`sitemap incluye una ruta de aviso no publicada (${ruta})`);
  for (const ruta of rutasPublicas) {
    const loc = canonicalDe(ruta);
    if (!locs.includes(loc)) fail(`sitemap no incluye ${loc}`);
  }
  for (const loc of locs) {
    if (!loc.startsWith(`${siteUrl}/`) && loc !== `${siteUrl}/`) fail(`URL de sitemap inesperada: ${loc}`);
    const pathname = new URL(loc).pathname;
    const candidates = resolveInternal(pathname);
    const list = Array.isArray(candidates) ? candidates : [candidates];
    const ok = await Promise.all(list.map((item) => exists(item)));
    if (!ok.some(Boolean)) fail(`sitemap apunta a una ruta sin HTML: ${loc}`);
  }
}

const robots = await readFile(path.join(root, "robots.txt"), "utf8");
if (!indexar) {
  if (!robots.includes("Disallow: /")) fail("Sin indexación, robots.txt debe llevar Disallow: /");
  if (robots.includes("Allow: /") || robots.includes("Sitemap:")) {
    fail("Sin indexación, robots.txt no debe permitir el rastreo ni publicar el sitemap");
  }
  for (const file of pageFiles) {
    const html = htmlFiles.get(file);
    if (!html?.includes('<meta name="robots" content="noindex">')) {
      fail(`${file}: sin indexación debe llevar meta robots noindex`);
    }
  }
} else {
  if (!robots.includes("Allow: /")) fail("Con indexación, robots.txt debe llevar Allow: /");
  if (robots.includes("Disallow: /")) fail("Con indexación, robots.txt no debe llevar Disallow: /");
  if (!robots.includes(`Sitemap: ${siteUrl}/sitemap.xml`)) {
    fail(`Con indexación, robots.txt debe declarar Sitemap: ${siteUrl}/sitemap.xml`);
  }
  for (const file of pageFiles) {
    const html = htmlFiles.get(file);
    const es404 = rutaDeArchivo(file) === "/404";
    if (es404) {
      if (!html?.includes('name="robots" content="noindex')) fail(`${file}: la 404 conserva noindex`);
    } else if (rutaDeArchivo(file) === "/donaciones") {
      if (!html?.includes('<meta name="robots" content="noindex')) {
        fail(`${file}: /donaciones conserva noindex`);
      }
    } else if (!html?.includes('<meta name="robots" content="index, follow">')) {
      fail(`${file}: con indexación debe llevar meta robots index, follow`);
    }
  }
}

const altPatio =
  "Sesión grupal en el patio de MentalCareClinic, con los rostros de los residentes difuminados";
const altTaller = "Pintura hecha en el taller de arte de la estancia residencial";
if (joined.includes(altPatio)) fail("La foto de la sesión grupal no debe publicarse");
if (joined.includes(altTaller)) fail("El dibujo del taller no debe publicarse");
if (joined.includes("no-publicar") || joined.includes("caras reconocibles")) {
  fail("Quedó texto que trata la foto grupal como no publicable");
}

if (!joined.includes("wa.me/529611003707")) fail("No aparece el WhatsApp general");
if (!joined.includes("wa.me/529613692795")) fail("No aparece el WhatsApp de consulta externa");
if (!joined.includes("tel:+529611003707")) fail("No aparece la llamada general");
if (!joined.includes("Agendar en Consulta Externa:")) fail("Falta el rótulo para agendar en Consulta Externa");

if (errors.length) {
  console.error(`Verificación fallida (${errors.length}):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Verificación correcta: ${pageFiles.length} páginas HTML, canónicas en ${siteUrl}, ${indexar ? "index, follow y Sitemap" : "noindex y Disallow: /"}.`,
);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
