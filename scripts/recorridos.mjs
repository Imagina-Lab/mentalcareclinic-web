import http from "node:http";
import { chromium } from "playwright-core";
import { chromeEjecutable, servir } from "./servir.mjs";

const puerto = 8796;
const origen = `http://127.0.0.1:${puerto}`;
const consulta = "?utm_source=a&utm_medium=b";
const errores = [];

function fallar(mensaje) {
  errores.push(mensaje);
}

function pedir(ruta, host = `127.0.0.1:${puerto}`) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: "127.0.0.1", port: puerto, path: ruta, method: "GET", headers: { Host: host } },
      (res) => {
        const trozos = [];
        res.on("data", (trozo) => trozos.push(trozo));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(trozos).toString("utf8"),
          }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function header(respuesta, nombre) {
  const valor = respuesta.headers[nombre.toLowerCase()];
  return Array.isArray(valor) ? valor.join(", ") : (valor ?? "");
}

function destinoBien(location, pathname, search, origen = `http://127.0.0.1:${puerto}`) {
  if (!location) return false;
  let url;
  let base;
  try {
    base = new URL(origen);
    url = new URL(location, base);
  } catch {
    return false;
  }
  return url.origin === base.origin && url.pathname === pathname && url.search === search;
}

const otroOrigin = "https://preview.example";
if (destinoBien("https://evil.example/consulta-externa", "/consulta-externa", "", otroOrigin)) {
  fallar("destinoBien aceptó un Location de otro origin");
}
if (destinoBien("//evil.com/x", "/x", "", otroOrigin)) {
  fallar("destinoBien aceptó un Location //evil.com/x");
}
if (!destinoBien("https://preview.example/consulta-externa?a=1", "/consulta-externa", "?a=1", otroOrigin)) {
  fallar("destinoBien rechazó un Location del mismo origin cuando el origin no es el local");
}

const claves = [
  "strict-transport-security",
  "content-security-policy",
  "x-frame-options",
  "x-content-type-options",
];

const servidor = await servir("dist", puerto);
const navegador = await chromium.launch({
  executablePath: await chromeEjecutable(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  const reglas = [
    ["/inicio", 301, "/"],
    ["/erep", 301, "/estancia-residencial"],
    ["/erpa", 301, "/estancia-residencial"],
    ["/historia", 302, "/"],
    ["/contacto", 302, "/"],
  ];
  for (const [ruta, status, destino] of reglas) {
    const primera = await pedir(`${ruta}${consulta}`);
    if (primera.status !== status || !destinoBien(header(primera, "location"), destino, consulta)) {
      fallar(`R6 ${ruta}: se esperaba ${status} a ${destino} conservando ${consulta}`);
    }
    const final = await pedir(`${destino === "/" ? "/" : destino}${consulta}`);
    if (final.status !== 200) fallar(`R6 ${destino}: el destino debe responder 200`);
    const conBarra = await pedir(`${ruta}/${consulta}`);
    if (conBarra.status !== status || !destinoBien(header(conBarra, "location"), destino, consulta)) {
      fallar(`R6 ${ruta}/: se esperaba ${status} directo a ${destino}, conservando la consulta`);
    }
  }
  const erpaMayus = await pedir(`/ERPA${consulta}`);
  if (erpaMayus.status !== 301 || !destinoBien(header(erpaMayus, "location"), "/estancia-residencial", consulta)) {
    fallar("R6 /ERPA: se esperaba 301 directo a /estancia-residencial, conservando la consulta");
  }

  const ausente = await pedir("/no-existe");
  if (ausente.status !== 404) fallar(`R7: se esperaba 404 y llegó ${ausente.status}`);
  for (const clave of claves) {
    if (!header(ausente, clave)) fallar(`R7: falta el encabezado ${clave} en la 404`);
  }
  if (header(ausente, "x-frame-options") !== "DENY") fallar("R7: X-Frame-Options debe ser DENY");
  if (header(ausente, "x-content-type-options") !== "nosniff") fallar("R7: falta nosniff");
  const pagina = await navegador.newPage();
  for (const [ruta, destino] of [
    ["/erpa", "/estancia-residencial"],
    ["/erep", "/estancia-residencial"],
  ]) {
    await pagina.goto(`${origen}${ruta}`, { waitUntil: "domcontentloaded" });
    const llegada = new URL(pagina.url()).pathname;
    if (llegada !== destino) fallar(`${ruta} llegó a ${llegada} y no a ${destino}`);
    const hrefs = await pagina.locator("a[href*='wa.me/']").evaluateAll((nodos) =>
      nodos.map((nodo) => nodo.getAttribute("href") ?? ""),
    );
    if (!hrefs.length) fallar(`${ruta}: la página final no tiene wa.me`);
    for (const href of hrefs) {
      if (!href.startsWith("https://wa.me/52")) fallar(`${ruta}: ${href} no empieza por https://wa.me/52`);
      if (!href.startsWith("https://wa.me/529611003707")) {
        fallar(`${ruta}: ${href} no es el 529611003707`);
      }
    }
    const html = await pagina.content();
    if (html.includes("2795")) fallar(`${ruta}: la página final contiene 2795`);
  }
  const app = await pedir("/", "app.mentalcareclinic.com");
  if (header(app, "x-robots-tag") !== "noindex") {
    fallar("R9: Host app.mentalcareclinic.com no envía X-Robots-Tag: noindex");
  }
  await pagina.goto(`${origen}/no-existe`, { waitUntil: "networkidle" });
  const cta = pagina.locator("a[href*='wa.me/'], a[href^='tel:']");
  if ((await cta.count()) < 1) fallar("R7: la 404 no muestra un CTA");
  await pagina.close();

  const medidas = [];
  for (const ancho of [768, 1280, 1440]) {
    const consultaPagina = await navegador.newPage({ viewport: { width: ancho, height: 900 } });
    await consultaPagina.goto(`${origen}/consulta-externa`, { waitUntil: "networkidle" });
    const caja = await consultaPagina.locator("figure.frame.gallery-foto--consultorio").boundingBox();
    const desborde = await consultaPagina.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (!caja) fallar(`consulta-externa ${ancho}px: falta figure.frame.gallery-foto--consultorio`);
    else {
      medidas.push(`${ancho}px ${Math.round(caja.width)}x${Math.round(caja.height)}`);
      if (caja.width > 440 || caja.height > 440) {
        fallar(`consulta-externa ${ancho}px: la foto mide ${Math.round(caja.width)}x${Math.round(caja.height)} y el tope es 440`);
      }
    }
    if (desborde) fallar(`consulta-externa ${ancho}px: hay desborde horizontal`);
    await consultaPagina.close();
  }
  if (medidas.length) console.log(`Foto del consultorio: ${medidas.join(", ")}.`);

  const inicio = await pedir("/");
  if (!inicio.body.includes('<meta name="robots" content="noindex">')) {
    fallar("R9: falta meta robots noindex");
  }
  const robots = await pedir("/robots.txt");
  if (!robots.body.includes("Disallow: /")) fallar("R9: robots.txt no lleva Disallow: /");
  const vista = await pedir("/", "x.vercel.app");
  if (header(vista, "x-robots-tag") !== "noindex") fallar("R9: Host x.vercel.app no envía X-Robots-Tag: noindex");
} catch (error) {
  fallar(error instanceof Error ? error.message : String(error));
} finally {
  await navegador.close();
  await new Promise((resolve) => servidor.close(resolve));
}

if (errores.length) {
  console.error(`Recorridos fallidos (${errores.length}):`);
  for (const error of errores) console.error(`- ${error}`);
  process.exit(1);
}

console.log("Recorridos R6, R7 y R9 correctos. R1 a R5 y R8 quedan para los PRs siguientes.");
