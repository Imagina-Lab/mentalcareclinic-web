import { TEXTOS, respuestaJson } from "./contrato.mjs";
import { esEmergencia } from "./emergencia.mjs";
import { modeloActual, pedirRespuesta } from "./openai.mjs";
import { origenPermitido } from "./origen.mjs";
import { promptDeSistema } from "./prompt.mjs";
import { contentTypeJson, leerCuerpoLimitado, validarSolicitud } from "./validar.mjs";

function error(estado, codigo, mensaje, extra) {
  return respuestaJson(estado, { tipo: "error", codigo, mensaje }, extra);
}

function registrar(opciones, linea) {
  const salida = opciones.registrar ?? ((texto) => console.log(texto));
  salida(JSON.stringify(linea));
}

export async function manejarChat(request, opciones = {}) {
  const inicio = (opciones.ahora ?? Date.now)();
  const env = opciones.env ?? process.env;
  const terminar = (respuesta, estado, extra = {}) => {
    registrar(opciones, {
      evento: "chat",
      estado,
      codigo: respuesta.status,
      ms: (opciones.ahora ?? Date.now)() - inicio,
      ...extra,
    });
    return respuesta;
  };

  if (request.method !== "POST") {
    return terminar(error(405, "metodo_no_permitido", TEXTOS.metodoNoPermitido, { Allow: "POST" }), "metodo");
  }

  const clave = (env.OPENAI_API_KEY ?? "").trim();
  if (env.CHAT_ENABLED !== "true" || !clave) {
    return terminar(respuestaJson(503, { tipo: "no_disponible", texto: TEXTOS.noDisponible }), "apagado");
  }

  if (!origenPermitido(request, env)) {
    return terminar(error(403, "origen_no_permitido", TEXTOS.origenNoPermitido), "origen");
  }

  if (!contentTypeJson(request.headers.get("content-type"))) {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "tipo");
  }

  const leido = await leerCuerpoLimitado(request);
  if (!leido.ok) {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "cuerpo");
  }

  let json;
  try {
    json = JSON.parse(leido.texto);
  } catch {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "json");
  }

  const validado = validarSolicitud(json);
  if (!validado.ok) {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "validacion");
  }

  if (validado.limite) {
    return terminar(respuestaJson(200, { tipo: "limite_sesion", texto: TEXTOS.limiteSesion }), "limite");
  }

  const textosUsuario = [
    validado.datos.mensaje,
    ...validado.datos.historial.filter((item) => item.rol === "usuario").map((item) => item.texto),
  ];
  if (textosUsuario.some((texto) => esEmergencia(texto))) {
    return terminar(respuestaJson(200, { tipo: "emergencia", texto: TEXTOS.emergencia }), "emergencia");
  }

  const resultado = await pedirRespuesta({
    fetchImpl: opciones.fetchImpl ?? fetch,
    apiKey: clave,
    instructions: promptDeSistema(),
    historial: validado.datos.historial,
    mensaje: validado.datos.mensaje,
    modelo: modeloActual(env),
    tiempoMs: opciones.tiempoMs,
  });

  if (!resultado.ok) {
    return terminar(respuestaJson(503, { tipo: "no_disponible", texto: TEXTOS.noDisponible }), "openai", {
      codigoHttp: resultado.codigoHttp || undefined,
    });
  }

  return terminar(
    respuestaJson(200, {
      tipo: "respuesta",
      texto: resultado.texto,
      turnosRestantes: Math.max(0, 12 - validado.datos.turno),
    }),
    "ok",
    {
      tokensEntrada: resultado.tokensEntrada,
      tokensSalida: resultado.tokensSalida,
    },
  );
}

export function metodoNoPermitido() {
  return error(405, "metodo_no_permitido", TEXTOS.metodoNoPermitido, { Allow: "POST" });
}
