import { randomBytes } from "node:crypto";
import { origenPermitido } from "../chat/origen.mjs";
import { TEXTOS, respuestaJson } from "./contrato.mjs";
import { emitirToken, leerToken } from "./tokens.mjs";
import { contentTypeJson, leerCuerpoLimitado, validarSolicitud } from "./validar.mjs";

function error(estado, codigo, mensaje, extra) {
  return respuestaJson(estado, { ok: false, codigo, mensaje }, extra);
}

function registrar(opciones, linea) {
  const salida = opciones.registrar ?? ((texto) => console.log(texto));
  salida(JSON.stringify(linea));
}

function modoSimulado(env) {
  const modo = String(env.BOLETIN_MODE ?? "").trim();
  return modo === "" || modo === "simulado";
}

let secretoSimuladoProceso = "";

function secretoAleatorioDeProceso() {
  if (!secretoSimuladoProceso) secretoSimuladoProceso = randomBytes(32).toString("hex");
  return secretoSimuladoProceso;
}

export function secretoBoletin(env = process.env) {
  const explicito = String(env.BOLETIN_TOKEN_SECRET ?? "").trim();
  if (explicito) return explicito;
  if (env.VERCEL_ENV === "production") return "";
  if (!modoSimulado(env)) return "";
  return secretoAleatorioDeProceso();
}

function candadoCerrado(env) {
  if (!modoSimulado(env)) return true;
  if (env.VERCEL_ENV === "production") return true;
  if (!secretoBoletin(env)) return true;
  return false;
}

const ACCIONES = new Set(["suscribir", "confirmar", "baja"]);

function accionDeBitacora(valor) {
  return ACCIONES.has(valor) ? valor : "invalida";
}

function urlSimulada(ruta, token) {
  return `${ruta}?t=${encodeURIComponent(token)}`;
}

export async function manejarBoletin(request, opciones = {}) {
  const inicio = (opciones.ahora ?? Date.now)();
  const env = opciones.env ?? process.env;
  const ahoraFn = opciones.ahora ?? Date.now;
  let accionLog = "";

  const terminar = (respuesta, accion = accionLog) => {
    registrar(opciones, {
      evento: "boletin",
      accion: accion ? accionDeBitacora(accion) : "",
      estado: respuesta.status,
      ms: ahoraFn() - inicio,
    });
    return respuesta;
  };

  if (request.method !== "POST") {
    return terminar(error(405, "metodo_no_permitido", TEXTOS.metodoNoPermitido, { Allow: "POST" }));
  }

  if (candadoCerrado(env)) {
    return terminar(error(503, "no_disponible", TEXTOS.noDisponible));
  }

  if (!origenPermitido(request, env)) {
    return terminar(error(403, "origen_no_permitido", TEXTOS.origenNoPermitido));
  }

  if (!contentTypeJson(request.headers.get("content-type"))) {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida));
  }

  const leido = await leerCuerpoLimitado(request);
  if (!leido.ok) {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida));
  }

  let json;
  try {
    json = JSON.parse(leido.texto);
  } catch {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida));
  }

  const validado = validarSolicitud(json);
  if (!validado.ok) {
    accionLog = accionDeBitacora(typeof json?.accion === "string" ? json.accion : "");
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida));
  }

  const { accion } = validado.datos;
  accionLog = accionDeBitacora(accion);
  const secreto = secretoBoletin(env);
  const ahora = ahoraFn();

  if (accion === "suscribir") {
    const token = emitirToken({
      secreto,
      proposito: "confirmar",
      correo: validado.datos.correo,
      ahora,
      env,
    });
    return terminar(
      respuestaJson(200, {
        ok: true,
        mensaje: TEXTOS.suscribir,
        simulacion: { confirmarUrl: urlSimulada("/publicaciones/confirmar", token) },
      }),
    );
  }

  const leidoToken = leerToken(validado.datos.token, {
    secreto,
    proposito: accion,
    ahora,
  });
  if (!leidoToken.ok) {
    if (leidoToken.motivo === "vencido") {
      return terminar(error(400, "enlace_vencido", TEXTOS.enlaceVencido));
    }
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida));
  }

  if (accion === "confirmar") {
    const baja = emitirToken({
      secreto,
      proposito: "baja",
      correo: leidoToken.datos.correo,
      ahora,
      env,
    });
    return terminar(
      respuestaJson(200, {
        ok: true,
        mensaje: TEXTOS.confirmar,
        simulacion: { bajaUrl: urlSimulada("/publicaciones/baja", baja) },
      }),
    );
  }

  return terminar(
    respuestaJson(200, {
      ok: true,
      mensaje: TEXTOS.baja,
    }),
  );
}

export function metodoNoPermitido() {
  return error(405, "metodo_no_permitido", TEXTOS.metodoNoPermitido, { Allow: "POST" });
}
