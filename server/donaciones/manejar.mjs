import { origenPermitido } from "../chat/origen.mjs";
import {
  MONEDA,
  RECEPTOR_SIMULADO,
  RESULTADOS_RESOLVER,
  TEXTOS,
  comisionDemo,
  contentTypeJson,
  entornoBloqueado,
  esRubro,
  eventoIdValido,
  idempotencyValida,
  leerCuerpoLimitado,
  modoPayPal,
  montoValido,
  netoDemo,
  operacionPublica,
  ordenIdValido,
  respuestaJson,
  rotuloDeModo,
} from "./contrato.mjs";
import {
  agregarOp,
  buscarOp,
  encabezadosEstado,
  estadoInicial,
  firmarEstado,
  leerEstadoDeSolicitud,
  recordarIk,
  recordarWebhook,
} from "./estado.mjs";
import { crearAdaptador, crearReferenciaOpaca, firmarWebhookSimulado, hexAleatorio, payloadCrearOrden } from "./adaptador-paypal.mjs";
import { aplicarPermisoDonante, cartasPublicas, ejecutarPasoCartas } from "./cartas.mjs";
import { crearBd } from "./bd.mjs";
import { cartasDonanteSandbox, manejarSandbox, manejarWebhookSandbox } from "./sandbox.mjs";

function registrar(opciones, linea) {
  const salida = opciones.registrar ?? ((texto) => console.log(texto));
  salida(JSON.stringify(linea));
}

function error(estadoHttp, codigo, mensaje, extra) {
  return respuestaJson(estadoHttp, { tipo: "error", codigo, mensaje }, extra);
}

function folioDemo(ahoraMs) {
  const fecha = new Date(ahoraMs);
  const y = fecha.getUTCFullYear();
  const m = String(fecha.getUTCMonth() + 1).padStart(2, "0");
  const d = String(fecha.getUTCDate()).padStart(2, "0");
  return `DEMO-${y}${m}${d}-${hexAleatorio(2)}`;
}

function snapshot(estado, env, extra = {}) {
  const modo = modoPayPal(env) === "sandbox" ? "sandbox" : "simulado";
  return {
    modo,
    rotulo: rotuloDeModo(modo),
    rubros: estado.rubros,
    operaciones: estado.ops.map(operacionPublica),
    cartas: cartasPublicas(estado.cartas),
    ...extra,
  };
}

function respuestaConEstado(estadoHttp, cuerpo, estado, secreto, request, env, extra = {}) {
  const token = firmarEstado(estado, secreto);
  return respuestaJson(estadoHttp, cuerpo, { ...encabezadosEstado(token, request, env), ...extra });
}

function contabilizar(estado, op) {
  if (op.contabilizada) return;
  const rubro = estado.rubros[op.rubro];
  rubro.saldo = Math.round((rubro.saldo + op.monto) * 100) / 100;
  op.contabilizada = true;
  if (rubro.saldo >= rubro.meta) rubro.cubierto = true;
}

function descontar(estado, op) {
  if (!op.contabilizada) return;
  const rubro = estado.rubros[op.rubro];
  rubro.saldo = Math.round((rubro.saldo - op.monto) * 100) / 100;
  op.contabilizada = false;
  if (rubro.saldo < rubro.meta) rubro.cubierto = false;
}

function verificarCaptura(op, captura) {
  if (!captura) return false;
  if (captura.moneda !== MONEDA) return false;
  if (captura.receptorId !== RECEPTOR_SIMULADO) return false;
  if (Math.round(captura.montoBruto * 100) !== Math.round(op.monto * 100)) return false;
  if (captura.referenciaOpaca !== op.ref) return false;
  return true;
}

function confirmarOp(estado, op, ahoraMs) {
  if (op.estado === "confirmada" && op.folio) return op;
  op.estado = "confirmada";
  if (!op.folio) op.folio = folioDemo(ahoraMs);
  contabilizar(estado, op);
  return op;
}

async function leerJson(request) {
  if (!contentTypeJson(request.headers.get("content-type"))) return { ok: false, motivo: "tipo" };
  const leido = await leerCuerpoLimitado(request);
  if (!leido.ok) return { ok: false, motivo: "cuerpo" };
  try {
    return { ok: true, json: JSON.parse(leido.texto || "null"), texto: leido.texto };
  } catch {
    return { ok: false, motivo: "json" };
  }
}

function candado(request, env) {
  return entornoBloqueado(request, env);
}

export async function manejarDonaciones(request, opciones = {}) {
  const inicio = (opciones.ahora ?? Date.now)();
  const env = opciones.env ?? process.env;
  const ahoraMs = (opciones.ahora ?? Date.now)();
  let accion = request.method === "GET" ? "consultar" : "";
  let rubroLog = "";
  let estadoOp = "";

  const terminar = (respuesta, codigoLog) => {
    registrar(opciones, {
      evento: "donaciones",
      accion,
      codigo: respuesta.status,
      estado: estadoOp || codigoLog,
      rubro: rubroLog,
      ms: (opciones.ahora ?? Date.now)() - inicio,
    });
    return respuesta;
  };

  if (request.method !== "GET" && request.method !== "POST") {
    return terminar(error(405, "metodo_no_permitido", TEXTOS.metodoNoPermitido, { Allow: "GET, POST" }), "metodo");
  }

  const bloqueo = candado(request, env);
  if (bloqueo) {
    return terminar(error(503, bloqueo.codigo, bloqueo.mensaje), "bloqueado");
  }

  if (!origenPermitido(request, env)) {
    return terminar(error(403, "origen_no_permitido", TEXTOS.origenNoPermitido), "origen");
  }

  let adaptador;
  try {
    adaptador = opciones.adaptador ?? crearAdaptador(env, { fetch: opciones.fetch });
  } catch {
    return terminar(error(503, "cobros_reales_bloqueados", TEXTOS.cobrosReales), "bloqueado");
  }

  const leidoEstado = leerEstadoDeSolicitud(request, env, ahoraMs);
  if (!leidoEstado.ok) {
    return terminar(error(400, "estado_invalido", TEXTOS.estadoInvalido), "estado");
  }
  const estado = leidoEstado.estado;
  const secreto = leidoEstado.secreto;

  if (adaptador.modo === "sandbox") {
    const contexto = {
      env,
      ahoraMs,
      estadoCookie: estado,
      adaptador,
      json: null,
      setAccion(valor) {
        accion = valor;
      },
      setRubro(valor) {
        rubroLog = valor;
      },
      setEstado(valor) {
        estadoOp = valor;
      },
    };
    if (request.method === "GET") {
      const respuesta = await manejarSandbox(request, opciones, contexto);
      return terminar(conCookie(respuesta, estado, secreto, request, env), "sandbox");
    }
    const cuerpoSandbox = await leerJson(request);
    if (!cuerpoSandbox.ok || !cuerpoSandbox.json || typeof cuerpoSandbox.json !== "object" || Array.isArray(cuerpoSandbox.json)) {
      return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "cuerpo");
    }
    contexto.json = cuerpoSandbox.json;
    accion = String(cuerpoSandbox.json.accion ?? "");
    if (accion === "cartas_donante" || accion === "cartas_paso") {
      try {
        if (accion === "cartas_donante") {
          const bd = opciones.bd ?? crearBd(env, opciones);
          const chequeo = await cartasDonanteSandbox(bd, cuerpoSandbox.json, estado);
          if (!chequeo.ok) return terminar(conCookie(chequeo.respuesta, estado, secreto, request, env), "cartas");
        }
        if (accion === "cartas_donante") {
          return terminar(cartasDonante(request, cuerpoSandbox.json, estado, secreto, env, true), "cartas");
        }
        const resultado = ejecutarPasoCartas(estado.cartas, cuerpoSandbox.json.paso, cuerpoSandbox.json.escenario);
        estado.cartas = resultado.cartas;
        if (!resultado.ok) {
          const http = resultado.codigo === "solicitud_invalida" ? 400 : 409;
          return terminar(
            respuestaConEstado(http, { tipo: "error", codigo: resultado.codigo, cartas: cartasPublicas(estado.cartas) }, estado, secreto, request, env),
            resultado.codigo,
          );
        }
        const rubros = (await manejarSandbox(new Request(request.url, { method: "GET", headers: request.headers }), opciones, contexto));
        return terminar(conCookie(rubros, estado, secreto, request, env), "cartas");
      } catch (err) {
        if (err?.codigo === "base_no_configurada" || err?.codigo === "base_no_disponible") {
          return terminar(error(503, "base_no_configurada", TEXTOS.baseNoConfigurada), "sandbox");
        }
        return terminar(error(503, "error_temporal", TEXTOS.errorTemporal), "error");
      }
    }
    const respuesta = await manejarSandbox(request, opciones, contexto);
    return terminar(conCookie(respuesta, estado, secreto, request, env), "sandbox");
  }

  if (request.method === "GET") {
    const url = new URL(request.url);
    const ordenId = url.searchParams.get("ordenId");
    const extra = {};
    if (ordenId) {
      const op = buscarOp(estado, ordenId);
      extra.operacion = op ? operacionPublica(op) : null;
      if (op) {
        estadoOp = op.estado;
        rubroLog = op.rubro;
      }
    }
    return terminar(respuestaConEstado(200, snapshot(estado, env, extra), estado, secreto, request, env), "ok");
  }

  const cuerpo = await leerJson(request);
  if (!cuerpo.ok || !cuerpo.json || typeof cuerpo.json !== "object" || Array.isArray(cuerpo.json)) {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "cuerpo");
  }

  accion = String(cuerpo.json.accion ?? "");
  try {
    if (accion === "crear_orden") {
      return terminar(await crearOrden(request, cuerpo.json, estado, secreto, env, adaptador, ahoraMs, (r) => {
        rubroLog = r;
      }, (e) => {
        estadoOp = e;
      }), "crear");
    }
    if (accion === "resolver_orden") {
      return terminar(await resolverOrden(request, cuerpo.json, estado, secreto, env, adaptador, ahoraMs, (r) => {
        rubroLog = r;
      }, (e) => {
        estadoOp = e;
      }), "resolver");
    }
    if (accion === "reembolsar") {
      return terminar(await reembolsar(request, cuerpo.json, estado, secreto, env, adaptador, (r) => {
        rubroLog = r;
      }, (e) => {
        estadoOp = e;
      }), "reembolso");
    }
    if (accion === "alternar_rubro_cubierto") {
      const rubro = cuerpo.json.rubro;
      if (!esRubro(rubro)) return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "validacion");
      rubroLog = rubro;
      estado.rubros[rubro].cubierto = !estado.rubros[rubro].cubierto;
      return terminar(respuestaConEstado(200, snapshot(estado, env), estado, secreto, request, env), "ok");
    }
    if (accion === "reiniciar_demo") {
      const fresco = estadoInicial(ahoraMs);
      return terminar(respuestaConEstado(200, snapshot(fresco, env), fresco, secreto, request, env), "ok");
    }
    if (accion === "cartas_donante") {
      return terminar(cartasDonante(request, cuerpo.json, estado, secreto, env), "cartas");
    }
    if (accion === "simular_webhook") {
      return terminar(await simularWebhook(request, cuerpo.json, estado, env), "simular_webhook");
    }
    if (accion === "cartas_paso") {
      const resultado = ejecutarPasoCartas(estado.cartas, cuerpo.json.paso, cuerpo.json.escenario);
      estado.cartas = resultado.cartas;
      if (!resultado.ok) {
        const http = resultado.codigo === "solicitud_invalida" ? 400 : 409;
        return terminar(
          respuestaConEstado(http, { tipo: "error", codigo: resultado.codigo, cartas: cartasPublicas(estado.cartas) }, estado, secreto, request, env),
          resultado.codigo,
        );
      }
      return terminar(respuestaConEstado(200, snapshot(estado, env), estado, secreto, request, env), "ok");
    }
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "accion");
  } catch (err) {
    if (err?.codigo === "sandbox_no_configurado") {
      return terminar(error(503, "sandbox_no_configurado", TEXTOS.sandboxNoConfigurado), "sandbox");
    }
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "error");
  }
}

async function crearOrden(request, json, estado, secreto, env, adaptador, ahoraMs, setRubro, setEstado) {
  const { rubro, montoMxn, idempotencyKey } = json;
  if (!esRubro(rubro) || !montoValido(montoMxn) || !idempotencyValida(idempotencyKey)) {
    return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  }
  setRubro(rubro);
  if (estado.rubros[rubro].cubierto) {
    return error(409, "rubro_cubierto", TEXTOS.rubroCubierto);
  }
  const previa = estado.ik[`c:${idempotencyKey}`];
  if (previa) {
    const op = buscarOp(estado, previa);
    if (op) {
      setEstado(op.estado);
      return respuestaConEstado(200, snapshot(estado, env, { duplicada: true, operacion: operacionPublica(op) }), estado, secreto, request, env);
    }
  }
  const referenciaOpaca = crearReferenciaOpaca(rubro);
  const creada = await adaptador.crearOrden({
    rubro,
    montoMxn,
    referenciaOpaca,
    idempotencyKey,
  });
  payloadCrearOrden({ rubro, montoMxn, referenciaOpaca, idempotencyKey });
  const op = {
    id: creada.ordenId,
    folio: null,
    ref: referenciaOpaca,
    rubro,
    monto: montoMxn,
    comision: comisionDemo(montoMxn),
    neto: netoDemo(montoMxn),
    estado: "creada",
    contabilizada: false,
    creadaEn: new Date(ahoraMs).toISOString(),
  };
  agregarOp(estado, op);
  recordarIk(estado, `c:${idempotencyKey}`, op.id);
  setEstado(op.estado);
  return respuestaConEstado(200, snapshot(estado, env, { operacion: operacionPublica(op) }), estado, secreto, request, env);
}

async function resolverOrden(request, json, estado, secreto, env, adaptador, ahoraMs, setRubro, setEstado) {
  const { ordenId, idempotencyKey, resultado } = json;
  if (!ordenIdValido(ordenId) || !idempotencyValida(idempotencyKey) || !RESULTADOS_RESOLVER.includes(resultado)) {
    return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  }
  const previa = estado.ik[`r:${idempotencyKey}`];
  if (previa) {
    const op = buscarOp(estado, previa);
    if (op) {
      setRubro(op.rubro);
      setEstado(op.estado);
      return respuestaConEstado(
        200,
        snapshot(estado, env, { duplicada: true, operacion: operacionPublica(op) }),
        estado,
        secreto,
        request,
        env,
      );
    }
  }
  const op = buscarOp(estado, ordenId);
  if (!op) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  setRubro(op.rubro);
  if (op.estado !== "creada" && op.estado !== "en_revision") {
    setEstado(op.estado);
    recordarIk(estado, `r:${idempotencyKey}`, op.id);
    return respuestaConEstado(
      200,
      snapshot(estado, env, { duplicada: true, operacion: operacionPublica(op) }),
      estado,
      secreto,
      request,
      env,
    );
  }

  const captura = await adaptador.capturarOrden(op.id, {
    escenario: resultado,
    referenciaOpaca: op.ref,
    montoMxn: op.monto,
  });

  if (resultado === "cancelar") {
    op.estado = "cancelada";
    recordarIk(estado, `r:${idempotencyKey}`, op.id);
    setEstado(op.estado);
    return respuestaConEstado(200, snapshot(estado, env, { operacion: operacionPublica(op) }), estado, secreto, request, env);
  }
  if (resultado === "rechazar") {
    op.estado = "rechazada";
    recordarIk(estado, `r:${idempotencyKey}`, op.id);
    setEstado(op.estado);
    return respuestaConEstado(200, snapshot(estado, env, { operacion: operacionPublica(op) }), estado, secreto, request, env);
  }
  if (resultado === "en_revision") {
    op.estado = "en_revision";
    recordarIk(estado, `r:${idempotencyKey}`, op.id);
    setEstado(op.estado);
    return respuestaConEstado(
      200,
      snapshot(estado, env, { operacion: operacionPublica(op), mensaje: TEXTOS.enRevision }),
      estado,
      secreto,
      request,
      env,
    );
  }

  if (resultado === "monto_incorrecto" || resultado === "receptor_incorrecto" || !verificarCaptura(op, captura)) {
    op.estado = "discrepancia";
    recordarIk(estado, `r:${idempotencyKey}`, op.id);
    setEstado(op.estado);
    return respuestaConEstado(
      422,
      { tipo: "error", codigo: "discrepancia", mensaje: TEXTOS.discrepancia, operacion: operacionPublica(op), rubros: estado.rubros },
      estado,
      secreto,
      request,
      env,
    );
  }

  confirmarOp(estado, op, ahoraMs);
  recordarIk(estado, `r:${idempotencyKey}`, op.id);
  setEstado(op.estado);
  return respuestaConEstado(
    200,
    snapshot(estado, env, {
      operacion: operacionPublica(op),
      mensaje: TEXTOS.gracias,
      aclaracion: TEXTOS.aclaracion,
    }),
    estado,
    secreto,
    request,
    env,
  );
}

async function reembolsar(request, json, estado, secreto, env, adaptador, setRubro, setEstado) {
  const { ordenId, idempotencyKey } = json;
  if (!ordenIdValido(ordenId) || !idempotencyValida(idempotencyKey)) {
    return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  }
  const previa = estado.ik[`f:${idempotencyKey}`];
  if (previa) {
    const op = buscarOp(estado, previa);
    if (op) {
      setRubro(op.rubro);
      setEstado(op.estado);
      return respuestaConEstado(
        200,
        snapshot(estado, env, { duplicada: true, operacion: operacionPublica(op) }),
        estado,
        secreto,
        request,
        env,
      );
    }
  }
  const op = buscarOp(estado, ordenId);
  if (!op) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  setRubro(op.rubro);
  if (op.estado === "reembolsada") {
    recordarIk(estado, `f:${idempotencyKey}`, op.id);
    setEstado(op.estado);
    return respuestaConEstado(
      200,
      snapshot(estado, env, { duplicada: true, operacion: operacionPublica(op) }),
      estado,
      secreto,
      request,
      env,
    );
  }
  if (op.estado !== "confirmada") {
    setEstado(op.estado);
    return error(409, "no_confirmada", TEXTOS.noConfirmada);
  }
  await adaptador.reembolsarCaptura(op.id, op.monto);
  descontar(estado, op);
  op.estado = "reembolsada";
  recordarIk(estado, `f:${idempotencyKey}`, op.id);
  setEstado(op.estado);
  return respuestaConEstado(200, snapshot(estado, env, { operacion: operacionPublica(op) }), estado, secreto, request, env);
}

async function simularWebhook(request, json, estado, env) {
  const ordenId = json.ordenId;
  const eventId = String(json.event_id ?? "");
  const tipo = String(json.event_type ?? "PAYMENT.CAPTURE.COMPLETED");
  if (!ordenIdValido(ordenId) || !eventoIdValido(eventId)) {
    return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  }
  const op = buscarOp(estado, ordenId);
  if (!op) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  const payload = {
    event_id: eventId,
    event_type: tipo,
    resource: {
      ordenId: op.id,
      monto: json.monto ?? op.monto,
      moneda: json.moneda ?? MONEDA,
      receptorId: json.receptorId ?? RECEPTOR_SIMULADO,
    },
  };
  const texto = JSON.stringify(payload);
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.set("x-paypal-sim-signature", firmarWebhookSimulado(texto, env));
  const token = request.headers.get("x-donaciones-estado") || "";
  if (token) headers.set("x-donaciones-estado", token);
  const webhookReq = new Request(new URL("/api/donaciones-webhook", request.url), {
    method: "POST",
    headers,
    body: texto,
  });
  return manejarWebhook(webhookReq, { env });
}

function conCookie(respuesta, estado, secreto, request, env) {
  const token = firmarEstado(estado, secreto);
  const headers = new Headers(respuesta.headers);
  const extra = encabezadosEstado(token, request, env);
  for (const [clave, valor] of Object.entries(extra)) headers.set(clave, valor);
  return new Response(respuesta.body, { status: respuesta.status, headers });
}

function cartasDonante(request, json, estado, secreto, env, sandbox = false) {
  const { permiso, ordenId } = json;
  if (!ordenIdValido(ordenId)) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  if (!sandbox) {
    const op = buscarOp(estado, ordenId);
    if (!op || op.estado !== "confirmada") return error(409, "no_confirmada", TEXTOS.noConfirmada);
    const resultado = aplicarPermisoDonante(estado.cartas, permiso);
    if (!resultado.ok) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
    estado.cartas = resultado.cartas;
    return respuestaConEstado(200, snapshot(estado, env, { operacion: operacionPublica(op) }), estado, secreto, request, env);
  }
  const resultado = aplicarPermisoDonante(estado.cartas, permiso);
  if (!resultado.ok) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  estado.cartas = resultado.cartas;
  return respuestaConEstado(200, snapshot(estado, env), estado, secreto, request, env);
}

export async function manejarWebhook(request, opciones = {}) {
  const inicio = (opciones.ahora ?? Date.now)();
  const env = opciones.env ?? process.env;
  const ahoraMs = (opciones.ahora ?? Date.now)();
  let accion = "webhook";
  let rubroLog = "";
  let estadoOp = "";

  const terminar = (respuesta, codigoLog) => {
    registrar(opciones, {
      evento: "donaciones",
      accion,
      codigo: respuesta.status,
      estado: estadoOp || codigoLog,
      rubro: rubroLog,
      ms: (opciones.ahora ?? Date.now)() - inicio,
    });
    return respuesta;
  };

  if (request.method !== "POST") {
    return terminar(error(405, "metodo_no_permitido", TEXTOS.metodoNoPermitido, { Allow: "POST" }), "metodo");
  }

  const bloqueo = candado(request, env);
  if (bloqueo) {
    return terminar(error(503, bloqueo.codigo, bloqueo.mensaje), "bloqueado");
  }

  let adaptador;
  try {
    adaptador = opciones.adaptador ?? crearAdaptador(env, { fetch: opciones.fetch });
  } catch {
    return terminar(error(503, "cobros_reales_bloqueados", TEXTOS.cobrosReales), "bloqueado");
  }

  const leido = await leerCuerpoLimitado(request);
  if (!leido.ok) {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "cuerpo");
  }

  if (adaptador.modo === "sandbox") {
    const contexto = {
      env,
      ahoraMs,
      adaptador,
      cuerpoCrudo: leido.texto,
      setAccion(valor) {
        accion = valor;
      },
      setRubro(valor) {
        rubroLog = valor;
      },
      setEstado(valor) {
        estadoOp = valor;
      },
    };
    return terminar(await manejarWebhookSandbox(request, opciones, contexto), "sandbox");
  }

  const verificacion = await adaptador.verificarWebhook(request.headers, leido.texto, env);
  if (!verificacion.valido) {
    return terminar(error(401, "firma_invalida", TEXTOS.firmaWebhook), "firma");
  }

  const leidoEstado = leerEstadoDeSolicitud(request, env, ahoraMs);
  if (!leidoEstado.ok) {
    return terminar(error(400, "estado_invalido", TEXTOS.estadoInvalido), "estado");
  }
  const estado = leidoEstado.estado;
  const secreto = leidoEstado.secreto;
  const payload = verificacion.payload ?? {};
  const eventId = String(verificacion.eventoId ?? payload.event_id ?? "");
  const tipo = String(verificacion.tipo ?? payload.event_type ?? "");
  accion = tipo || "webhook";

  if (!eventoIdValido(eventId)) {
    return terminar(error(400, "solicitud_invalida", TEXTOS.solicitudInvalida), "evento");
  }
  if (estado.wh.includes(eventId)) {
    return terminar(respuestaConEstado(200, { duplicado: true }, estado, secreto, request, env), "duplicado");
  }

  const recurso = payload.resource ?? {};
  const ordenId = recurso.ordenId;
  const op = buscarOp(estado, ordenId);
  if (!op) {
    recordarWebhook(estado, eventId);
    return terminar(respuestaConEstado(200, snapshot(estado, env, { ignorado: true }), estado, secreto, request, env), "ignorado");
  }
  rubroLog = op.rubro;

  const monto = Number(recurso.monto);
  const moneda = recurso.moneda;
  const receptorId = recurso.receptorId;
  const coincide =
    moneda === MONEDA &&
    receptorId === RECEPTOR_SIMULADO &&
    Number.isFinite(monto) &&
    Math.round(monto * 100) === Math.round(op.monto * 100);

  if (!coincide) {
    recordarWebhook(estado, eventId);
    if (op.estado === "confirmada" || op.estado === "reembolsada" || op.contabilizada) {
      estadoOp = op.estado;
      return terminar(
        respuestaConEstado(200, snapshot(estado, env, { ignorado: true, operacion: operacionPublica(op) }), estado, secreto, request, env),
        "terminal",
      );
    }
    op.estado = "discrepancia";
    estadoOp = op.estado;
    return terminar(
      respuestaConEstado(
        422,
        { tipo: "error", codigo: "discrepancia", mensaje: TEXTOS.discrepancia, operacion: operacionPublica(op) },
        estado,
        secreto,
        request,
        env,
      ),
      "discrepancia",
    );
  }

  if (tipo === "PAYMENT.CAPTURE.COMPLETED") {
    if (op.estado === "confirmada" || op.contabilizada) {
      recordarWebhook(estado, eventId);
      estadoOp = op.estado;
      return terminar(
        respuestaConEstado(200, snapshot(estado, env, { duplicado: true, operacion: operacionPublica(op) }), estado, secreto, request, env),
        "duplicado",
      );
    }
    if (op.estado !== "en_revision" && op.estado !== "creada") {
      recordarWebhook(estado, eventId);
      estadoOp = op.estado;
      return terminar(respuestaConEstado(200, snapshot(estado, env, { operacion: operacionPublica(op) }), estado, secreto, request, env), "ok");
    }
    confirmarOp(estado, op, ahoraMs);
    recordarWebhook(estado, eventId);
    estadoOp = op.estado;
    return terminar(
      respuestaConEstado(
        200,
        snapshot(estado, env, {
          operacion: operacionPublica(op),
          mensaje: TEXTOS.gracias,
          aclaracion: TEXTOS.aclaracion,
        }),
        estado,
        secreto,
        request,
        env,
      ),
      "ok",
    );
  }

  if (tipo === "PAYMENT.CAPTURE.REFUNDED") {
    if (op.estado === "reembolsada") {
      recordarWebhook(estado, eventId);
      estadoOp = op.estado;
      return terminar(
        respuestaConEstado(200, { duplicado: true, operacion: operacionPublica(op) }, estado, secreto, request, env),
        "duplicado",
      );
    }
    if (op.estado !== "confirmada") {
      recordarWebhook(estado, eventId);
      estadoOp = op.estado;
      return terminar(error(409, "no_confirmada", TEXTOS.noConfirmada), "no_confirmada");
    }
    descontar(estado, op);
    op.estado = "reembolsada";
    recordarWebhook(estado, eventId);
    estadoOp = op.estado;
    return terminar(respuestaConEstado(200, snapshot(estado, env, { operacion: operacionPublica(op) }), estado, secreto, request, env), "ok");
  }

  recordarWebhook(estado, eventId);
  estadoOp = op.estado;
  return terminar(respuestaConEstado(200, snapshot(estado, env, { ignorado: true }), estado, secreto, request, env), "ignorado");
}

export function metodoNoPermitidoDonaciones() {
  return error(405, "metodo_no_permitido", TEXTOS.metodoNoPermitido, { Allow: "GET, POST" });
}

export function metodoNoPermitidoWebhook() {
  return error(405, "metodo_no_permitido", TEXTOS.metodoNoPermitido, { Allow: "POST" });
}
