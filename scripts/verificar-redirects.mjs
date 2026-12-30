import http from "node:http";
import { readFile } from "node:fs/promises";
import { servir } from "./servir.mjs";

const puerto = 8791;
const consulta = "?utm_source=a&utm_medium=b";
const consultaX = "?utm_source=x&utm_medium=y";
const paginas = [
  "/",
  "/estancia-residencial",
  "/consulta-externa",
  "/publicaciones",
  "/publicaciones/2026-12",
  "/avisodeprivacidad",
];
const errores = [];

function fallar(mensaje) {
  errores.push(mensaje);
}

function pedir(ruta, host = `127.0.0.1:${puerto}`) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: puerto,
        path: ruta,
        method: "GET",
        headers: { Host: host },
      },
      (res) => {
        const trozos = [];
        res.on("data", (trozo) => trozos.push(trozo));
        res.on("end", () => {
          res.body = Buffer.concat(trozos).toString("utf8");
          resolve(res);
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function encabezado(res, nombre) {
  const valor = res.headers[nombre.toLowerCase()];
  if (Array.isArray(valor)) return valor.join(", ");
  return valor ?? null;
}

function exigirSeguridad(ruta, res, pares) {
  for (const [nombre, valor] of pares) {
    const recibido = encabezado(res, nombre);
    if (recibido !== valor) fallar(`${ruta}: falta ${nombre}: ${valor} (llegó ${recibido})`);
  }
}

function exigirRobots(ruta, res, vistaPrevia) {
  const robots = encabezado(res, "x-robots-tag");
  if (vistaPrevia && robots !== "noindex") fallar(`${ruta}: falta X-Robots-Tag: noindex`);
  if (!vistaPrevia && robots) fallar(`${ruta}: este host no debe enviar X-Robots-Tag (${robots})`);
}

function ubicacionBien(location, pathname, search, origen = `http://127.0.0.1:${puerto}`) {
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

function cuerpoDe(res) {
  return res.body ?? "";
}

const vercel = JSON.parse(await readFile("vercel.json", "utf8"));
const reglaSeguridad = (vercel.routes ?? []).find(
  (regla) => regla.continue && !regla.status && !regla.has && regla.headers?.["Content-Security-Policy"],
);
const seguridad = Object.entries(reglaSeguridad?.headers ?? {});

const servidor = await servir("dist", puerto);
try {
  const reglas = [
    ["/inicio", 301, "/"],
    ["/estabilizacion", 301, "/estancia-residencial"],
    ["/residencia-puertas-abiertas", 301, "/estancia-residencial"],
    ["/erep", 301, "/estancia-residencial"],
    ["/erpa", 301, "/estancia-residencial"],
    ["/privacidad", 301, "/avisodeprivacidad"],
    ["/historia", 302, "/"],
    ["/contacto", 302, "/"],
    ["/boletin", 301, "/publicaciones"],
    ["/boletin/2026-12", 301, "/publicaciones/2026-12"],
  ];
  for (const search of [consulta, consultaX]) {
    for (const [origen, status, destino] of reglas) {
      const respuesta = await pedir(`${origen}${search}`);
      if (respuesta.statusCode !== status) {
        fallar(`${origen}${search}: se esperaba ${status} y llegó ${respuesta.statusCode}`);
      }
      const location = encabezado(respuesta, "location");
      if (!ubicacionBien(location, destino, search)) {
        fallar(`${origen}${search}: Location «${location}» no conserva la consulta hacia ${destino}`);
      }
      exigirSeguridad(`${origen}${search}`, respuesta, seguridad);
      exigirRobots(`${origen}${search}`, respuesta, true);

      const conBarra = await pedir(`${origen}/${search}`);
      if (conBarra.statusCode !== status) {
        fallar(`${origen}/${search}: se esperaba ${status} directo y llegó ${conBarra.statusCode}`);
      }
      const locationBarra = encabezado(conBarra, "location");
      if (!ubicacionBien(locationBarra, destino, search)) {
        fallar(`${origen}/${search}: Location «${locationBarra}» no es ${status} directo a ${destino}`);
      }
      exigirSeguridad(`${origen}/${search}`, conBarra, seguridad);
      exigirRobots(`${origen}/${search}`, conBarra, true);
    }
  }

  const mayusculas = [
    ["/ERPA", 301, "/estancia-residencial"],
    ["/Erpa", 301, "/estancia-residencial"],
    ["/ERPA/", 301, "/estancia-residencial"],
    ["/Erep", 301, "/estancia-residencial"],
    ["/INICIO", 301, "/"],
    ["/HISTORIA", 302, "/"],
    ["/Contacto", 302, "/"],
    ["/BOLETIN", 301, "/publicaciones"],
    ["/Boletin/", 301, "/publicaciones"],
    ["/BOLETIN/2026-12", 301, "/publicaciones/2026-12"],
  ];
  for (const [origen, status, destino] of mayusculas) {
    const respuesta = await pedir(`${origen}${consulta}`);
    if (respuesta.statusCode !== status) fallar(`${origen}: se esperaba ${status} y llegó ${respuesta.statusCode}`);
    if (!ubicacionBien(encabezado(respuesta, "location"), destino, consulta)) {
      fallar(`${origen}: Location «${encabezado(respuesta, "location")}» no va a ${destino}`);
    }
    exigirSeguridad(origen, respuesta, seguridad);
    exigirRobots(origen, respuesta, true);
  }

  const barra = await pedir(`/consulta-externa/${consulta}`);
  if (barra.statusCode !== 308) fallar(`/consulta-externa/: se esperaba 308 y llegó ${barra.statusCode}`);
  if (!ubicacionBien(encabezado(barra, "location"), "/consulta-externa", consulta)) {
    fallar(`/consulta-externa/: Location «${encabezado(barra, "location")}» no quita la barra conservando la consulta`);
  }
  exigirSeguridad("/consulta-externa/", barra, seguridad);
  exigirRobots("/consulta-externa/", barra, false);

  for (const ruta of [
    "//evil.com/",
    "///evil.com/",
    "/\\evil.com/",
    "/%2Fevil.com/",
    "/%5Cevil.com/",
    "/\\/evil.com/",
    "/\\\\evil.com/",
  ]) {
    const respuesta = await pedir(ruta);
    if (respuesta.statusCode !== 404) {
      fallar(`${ruta}: se esperaba 404 y llegó ${respuesta.statusCode}`);
    }
    const location = encabezado(respuesta, "location");
    if (location) fallar(`${ruta}: el 404 no debe traer Location (llegó «${location}»)`);
  }

  const otroOrigin = "https://preview.example";
  if (ubicacionBien("https://evil.example/consulta-externa", "/consulta-externa", "", otroOrigin)) {
    fallar("ubicacionBien aceptó un Location de otro origin");
  }
  if (ubicacionBien("//evil.com/x", "/x", "", otroOrigin)) {
    fallar("ubicacionBien aceptó un Location //evil.com/x");
  }
  if (!ubicacionBien("https://preview.example/consulta-externa?a=1", "/consulta-externa", "?a=1", otroOrigin)) {
    fallar("ubicacionBien rechazó un Location del mismo origin cuando el origin no es el local");
  }

  for (const host of ["x.vercel.app", "app.mentalcareclinic.com"]) {
    const vistaHost = await pedir(`/erpa${consulta}`, host);
    if (vistaHost.statusCode !== 301) fallar(`Host ${host} /erpa: se esperaba 301 y llegó ${vistaHost.statusCode}`);
    exigirSeguridad(`${host} /erpa`, vistaHost, seguridad);
    exigirRobots(`${host} /erpa`, vistaHost, true);
    if (!ubicacionBien(encabezado(vistaHost, "location"), "/estancia-residencial", consulta, `http://${host}`)) {
      fallar(`Host ${host} /erpa no conserva el query string`);
    }
    const barraHost = await pedir(`/consulta-externa/${consulta}`, host);
    if (barraHost.statusCode !== 308) {
      fallar(`Host ${host} /consulta-externa/: se esperaba 308 y llegó ${barraHost.statusCode}`);
    }
    exigirSeguridad(`${host} /consulta-externa/`, barraHost, seguridad);
    exigirRobots(`${host} /consulta-externa/`, barraHost, true);
    if (!ubicacionBien(encabezado(barraHost, "location"), "/consulta-externa", consulta, `http://${host}`)) {
      fallar(`Host ${host} /consulta-externa/ no conserva el query string`);
    }
    const inicioHost = await pedir("/", host);
    if (inicioHost.statusCode !== 200) fallar(`Host ${host} /: se esperaba 200`);
    exigirRobots(`${host} /`, inicioHost, true);
    exigirSeguridad(`${host} /`, inicioHost, seguridad);
    const ausenteHost = await pedir("/no-existe", host);
    if (ausenteHost.statusCode !== 404) fallar(`Host ${host} /no-existe: se esperaba 404`);
    exigirRobots(`${host} /no-existe`, ausenteHost, true);
    exigirSeguridad(`${host} /no-existe`, ausenteHost, seguridad);
  }

  for (const pagina of paginas) {
    const respuesta = await pedir(pagina);
    if (respuesta.statusCode !== 200) fallar(`${pagina}: se esperaba 200 y llegó ${respuesta.statusCode}`);
    const location = encabezado(respuesta, "location");
    if (location) fallar(`${pagina}: no debe redirigir (Location ${location})`);
    exigirSeguridad(pagina, respuesta, seguridad);
    exigirRobots(pagina, respuesta, false);
    const preview = await pedir(pagina, "x.vercel.app");
    exigirSeguridad(`${pagina} preview`, preview, seguridad);
    exigirRobots(`${pagina} preview`, preview, true);
  }

  const ausente = await pedir("/no-existe");
  if (ausente.statusCode !== 404) fallar(`/no-existe: se esperaba 404 y llegó ${ausente.statusCode}`);
  if (!cuerpoDe(ausente).includes("Esta página no existe")) {
    fallar("/no-existe: no sirvió la página 404 de dist");
  }
  if (!cuerpoDe(ausente).includes("wa.me/")) fallar("/no-existe: la 404 no tiene el CTA de WhatsApp");
  exigirSeguridad("/no-existe", ausente, seguridad);
  exigirRobots("/no-existe", ausente, false);
  const ausentePreview = await pedir("/no-existe", "x.vercel.app");
  exigirRobots("/no-existe preview", ausentePreview, true);
  exigirSeguridad("/no-existe preview", ausentePreview, seguridad);
} finally {
  await new Promise((resolve) => servidor.close(resolve));
}

if (errores.length) {
  console.error(`Redirecciones fallidas (${errores.length}):`);
  for (const error of errores) console.error(`- ${error}`);
  process.exit(1);
}

console.log("Redirecciones correctas: 301/302 con utm y mayúsculas, 308 de barra final, 200, 404 propia y X-Robots-Tag en *.vercel.app y en app.mentalcareclinic.com.");
