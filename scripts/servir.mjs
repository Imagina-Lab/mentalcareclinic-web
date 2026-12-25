import { createReadStream } from "node:fs";
import { access, readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";

const tipos = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".avif", "image/avif"],
  [".xml", "application/xml"],
  [".txt", "text/plain; charset=utf-8"],
  [".ico", "image/x-icon"],
]);

async function existe(archivo) {
  try {
    const info = await stat(archivo);
    return info.isFile();
  } catch {
    return false;
  }
}

function hostDe(valor) {
  return String(valor ?? "").split(":")[0];
}

function condicionCumple(condicion, host) {
  if (condicion.type !== "host") return false;
  return new RegExp(`^(?:${condicion.value})$`).test(host);
}

function hostCoincide(has, host) {
  if (!has?.length) return true;
  return has.every((condicion) => condicionCumple(condicion, hostDe(host)));
}

/** Las clases `[eE]` de `vercel.json` cubren mayúsculas. No se añade la bandera `i`. */
function compilarSrc(src) {
  return new RegExp(String(src));
}

function locationDe(plantilla, grupos, search) {
  const conGrupos = plantilla.replace(/\$(\d+)/g, (_, indice) => grupos[Number(indice)] ?? "");
  const location = conGrupos.includes("?") || !search ? conGrupos : `${conGrupos}${search}`;
  if (location.startsWith("//") || location.startsWith("/\\")) return "";
  return location;
}

function aplicarEncabezados(destino, encabezados, grupos, search) {
  for (const [clave, valor] of Object.entries(encabezados ?? {})) {
    destino[clave] = clave === "Location" ? locationDe(valor, grupos, search) : valor;
  }
}

async function archivoEstatico(raiz, ruta) {
  const candidatos = [];
  if (ruta.endsWith("/")) candidatos.push(path.join(raiz, ruta, "index.html"));
  else {
    candidatos.push(path.join(raiz, ruta));
    candidatos.push(path.join(raiz, ruta, "index.html"));
  }
  for (const candidato of candidatos) {
    const relativo = path.relative(raiz, candidato);
    if (relativo.startsWith("..") || path.isAbsolute(relativo)) continue;
    if (await existe(candidato)) return candidato;
  }
  return null;
}

function archivoDestino(raiz, dest) {
  const limpio = String(dest).replace(/^\//, "");
  const archivo = path.resolve(raiz, limpio);
  const relativo = path.relative(raiz, archivo);
  if (relativo.startsWith("..") || path.isAbsolute(relativo)) return null;
  return archivo;
}

async function cuerpoDe(req) {
  const trozos = [];
  for await (const trozo of req) trozos.push(trozo);
  return Buffer.concat(trozos);
}

async function responderApi(req, res, host, manejador) {
  if (!process.env.CHAT_DEV_LOCAL) process.env.CHAT_DEV_LOCAL = "1";
  const metodo = req.method ?? "GET";
  const encabezados = new Headers();
  for (const [clave, valor] of Object.entries(req.headers)) {
    if (typeof valor === "string") encabezados.set(clave, valor);
    else if (Array.isArray(valor)) encabezados.set(clave, valor.join(", "));
  }
  if (!encabezados.has("host")) encabezados.set("host", host);
  const cuerpo = metodo === "GET" || metodo === "HEAD" ? undefined : await cuerpoDe(req);
  const request = new Request(`http://${host}${req.url ?? "/"}`, {
    method: metodo,
    headers: encabezados,
    body: cuerpo && cuerpo.length ? cuerpo : undefined,
  });
  const respuesta = await manejador(request, metodo);
  const cabeceras = {};
  respuesta.headers.forEach((valor, clave) => {
    cabeceras[clave] = valor;
  });
  res.writeHead(respuesta.status, cabeceras);
  if (metodo === "HEAD") {
    res.end();
    return;
  }
  res.end(Buffer.from(await respuesta.arrayBuffer()));
}

async function responderDonaciones(req, res, host) {
  const { manejarDonaciones, metodoNoPermitidoDonaciones } = await import("../server/donaciones/manejar.mjs");
  await responderApi(req, res, host, (request, metodo) =>
    metodo === "GET" || metodo === "POST" ? manejarDonaciones(request) : metodoNoPermitidoDonaciones(),
  );
}

async function responderWebhookDonaciones(req, res, host) {
  const { manejarWebhook, metodoNoPermitidoWebhook } = await import("../server/donaciones/manejar.mjs");
  await responderApi(req, res, host, (request, metodo) =>
    metodo === "POST" ? manejarWebhook(request) : metodoNoPermitidoWebhook(),
  );
}

async function responderChat(req, res, host) {
  const { manejarChat, metodoNoPermitido } = await import("../server/chat/manejar.mjs");
  const metodo = req.method ?? "GET";
  const encabezados = new Headers();
  for (const [clave, valor] of Object.entries(req.headers)) {
    if (typeof valor === "string") encabezados.set(clave, valor);
    else if (Array.isArray(valor)) encabezados.set(clave, valor.join(", "));
  }
  if (!encabezados.has("host")) encabezados.set("host", host);
  const cuerpo = metodo === "GET" || metodo === "HEAD" ? undefined : await cuerpoDe(req);
  const request = new Request(`http://${host}${req.url ?? "/api/chat"}`, {
    method: metodo,
    headers: encabezados,
    body: cuerpo && cuerpo.length ? cuerpo : undefined,
  });
  const respuesta = metodo === "POST" ? await manejarChat(request) : metodoNoPermitido();
  const cabeceras = {};
  respuesta.headers.forEach((valor, clave) => {
    cabeceras[clave] = valor;
  });
  res.writeHead(respuesta.status, cabeceras);
  if (metodo === "HEAD") {
    res.end();
    return;
  }
  res.end(Buffer.from(await respuesta.arrayBuffer()));
}

export async function servir(raiz, puerto) {
  const config = JSON.parse(await readFile(path.resolve("vercel.json"), "utf8"));
  const server = http.createServer(async (req, res) => {
    const host = req.headers.host ?? `127.0.0.1:${puerto}`;
    // La ruta se toma del request, sin que `new URL` convierta `//host/`
    // en otro origen antes de aplicar `routes`.
    const crudo = req.url ?? "/";
    const corte = crudo.indexOf("?");
    const pathCrudo = corte === -1 ? crudo : crudo.slice(0, corte);
    const search = corte === -1 ? "" : crudo.slice(corte);
    const ruta = pathCrudo;
    if (ruta.includes("\0") || ruta.includes("..")) {
      res.writeHead(400);
      res.end();
      return;
    }

    if (ruta === "/api/chat") {
      await responderChat(req, res, host);
      return;
    }
    if (ruta === "/api/donaciones" || ruta.startsWith("/api/donaciones?")) {
      await responderDonaciones(req, res, host);
      return;
    }
    if (ruta === "/api/donaciones-webhook") {
      await responderWebhookDonaciones(req, res, host);
      return;
    }

    const acumulados = {};
    const responderArchivo = (estado, archivo) => {
      const cabecerasArchivo = {
        "content-type": tipos.get(path.extname(archivo)) ?? "application/octet-stream",
        ...acumulados,
      };
      res.writeHead(estado, cabecerasArchivo);
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      createReadStream(archivo).pipe(res);
    };

    // Solo `routes`, en orden. Una regla con status termina.
    // Si Location no trae "?", se le concatena el query: es lo que hay que
    // confirmar en la vista previa. La documentación de routes no lo garantiza.
    for (const regla of config.routes ?? []) {
      if (regla.handle === "filesystem") {
        const archivo = await archivoEstatico(raiz, ruta);
        if (archivo) {
          responderArchivo(200, archivo);
          return;
        }
        continue;
      }
      if (!regla.src || !hostCoincide(regla.has, host)) continue;
      const srcCompilado = compilarSrc(regla.src);
      const grupos = srcCompilado.exec(ruta);
      if (!grupos) continue;
      aplicarEncabezados(acumulados, regla.headers, grupos, search);
      if (regla.continue) continue;
      if (regla.dest) {
        const archivo = archivoDestino(raiz, regla.dest);
        if (!archivo || !(await existe(archivo))) {
          res.writeHead(regla.status ?? 404, acumulados);
          res.end();
          return;
        }
        responderArchivo(regla.status ?? 200, archivo);
        return;
      }
      if (regla.status) {
        if (acumulados.Location === "") {
          delete acumulados.Location;
          res.writeHead(404, acumulados);
          res.end();
          return;
        }
        res.writeHead(regla.status, acumulados);
        res.end();
        return;
      }
    }

    res.writeHead(404, acumulados);
    res.end();
  });
  await new Promise((resolve) => server.listen(puerto, "127.0.0.1", resolve));
  return server;
}

export async function chromeEjecutable() {
  for (const candidato of ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome"]) {
    try {
      await access(candidato);
      return candidato;
    } catch {
      /* sigue */
    }
  }
  throw new Error("No está Google Chrome");
}
