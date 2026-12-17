import http from "node:http";
import { readFile } from "node:fs/promises";
import { servir } from "./servir.mjs";

const puerto = 8791;
const consulta = "?utm_source=a&utm_medium=b";
const consultaX = "?utm_source=x&utm_medium=y";
const paginas = ["/", "/residencia-puertas-abiertas", "/estabilizacion", "/consulta-externa", "/historia", "/contacto"];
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
    ["/inicio", "/"],
    ["/erpa", "/residencia-puertas-abiertas"],
    ["/erep", "/estabilizacion"],
    ["/privacidad", "/avisodeprivacidad"],
  ];
  for (const search of [consulta, consultaX]) {
    for (const [origen, destino] of reglas) {
      const respuesta = await pedir(`${origen}${search}`);
      if (respuesta.statusCode !== 301) fallar(`${origen}${search}: se esperaba 301 y llegó ${respuesta.statusCode}`);
      const location = encabezado(respuesta, "location");
      if (!ubicacionBien(location, destino, search)) {
        fallar(`${origen}${search}: Location «${location}» no conserva la consulta hacia ${destino}`);
      }
      exigirSeguridad(`${origen}${search}`, respuesta, seguridad);
      exigirRobots(`${origen}${search}`, respuesta, true);

      const conBarra = await pedir(`${origen}/${search}`);
      if (conBarra.statusCode !== 301) {
        fallar(`${origen}/${search}: se esperaba 301 directo y llegó ${conBarra.statusCode}`);
      }
      const locationBarra = encabezado(conBarra, "location");
      if (!ubicacionBien(locationBarra, destino, search)) {
        fallar(`${origen}/${search}: Location «${locationBarra}» no es 301 directo a ${destino}`);
      }
      exigirSeguridad(`${origen}/${search}`, conBarra, seguridad);
      exigirRobots(`${origen}/${search}`, conBarra, true);
    }
  }

  const mayusculas = [
    ["/ERPA", "/residencia-puertas-abiertas"],
    ["/Erpa", "/residencia-puertas-abiertas"],
    ["/ERPA/", "/residencia-puertas-abiertas"],
    ["/Erep", "/estabilizacion"],
    ["/INICIO", "/"],
  ];
  for (const [origen, destino] of mayusculas) {
    const respuesta = await pedir(`${origen}${consulta}`);
    if (respuesta.statusCode !== 301) fallar(`${origen}: se esperaba 301 y llegó ${respuesta.statusCode}`);
    if (!ubicacionBien(encabezado(respuesta, "location"), destino, consulta)) {
      fallar(`${origen}: Location «${encabezado(respuesta, "location")}» no va a ${destino}`);
    }
    exigirSeguridad(origen, respuesta, seguridad);
    exigirRobots(origen, respuesta, true);
  }

  const contacto = await pedir(`/contacto/${consulta}`);
  if (contacto.statusCode !== 308) fallar(`/contacto/: se esperaba 308 y llegó ${contacto.statusCode}`);
  if (!ubicacionBien(encabezado(contacto, "location"), "/contacto", consulta)) {
    fallar(`/contacto/: Location «${encabezado(contacto, "location")}» no quita la barra conservando la consulta`);
  }
  exigirSeguridad("/contacto/", contacto, seguridad);
  exigirRobots("/contacto/", contacto, false);

  const origenLocal = `http://127.0.0.1:${puerto}`;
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
  if (ubicacionBien("https://evil.example/contacto", "/contacto", "", otroOrigin)) {
    fallar("ubicacionBien aceptó un Location de otro origin");
  }
  if (ubicacionBien("//evil.com/x", "/x", "", otroOrigin)) {
    fallar("ubicacionBien aceptó un Location //evil.com/x");
  }
  if (!ubicacionBien("https://preview.example/contacto?a=1", "/contacto", "?a=1", otroOrigin)) {
    fallar("ubicacionBien rechazó un Location del mismo origin cuando el origin no es el local");
  }

  for (const host of ["x.vercel.app", "app.mentalcareclinic.com"]) {
    const vistaHost = await pedir(`/erpa${consulta}`, host);
    if (vistaHost.statusCode !== 301) fallar(`Host ${host} /erpa: se esperaba 301 y llegó ${vistaHost.statusCode}`);
    exigirSeguridad(`${host} /erpa`, vistaHost, seguridad);
    exigirRobots(`${host} /erpa`, vistaHost, true);
    if (!ubicacionBien(encabezado(vistaHost, "location"), "/residencia-puertas-abiertas", consulta, `http://${host}`)) {
      fallar(`Host ${host} /erpa no conserva el query string`);
    }
    const barraHost = await pedir(`/contacto/${consulta}`, host);
    if (barraHost.statusCode !== 308) fallar(`Host ${host} /contacto/: se esperaba 308 y llegó ${barraHost.statusCode}`);
    exigirSeguridad(`${host} /contacto/`, barraHost, seguridad);
    exigirRobots(`${host} /contacto/`, barraHost, true);
    if (!ubicacionBien(encabezado(barraHost, "location"), "/contacto", consulta, `http://${host}`)) {
      fallar(`Host ${host} /contacto/ no conserva el query string`);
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

console.log("Redirecciones correctas: 301 con utm y mayúsculas, 308 de barra final, 200, 404 propia y X-Robots-Tag en *.vercel.app y en app.mentalcareclinic.com.");
