import {
  MONEDA,
  TEXTOS,
  esRubro,
  eventoIdValido,
  idempotencyValida,
  montoValido,
  operacionPublica,
  ordenIdPayPalValido,
  origenRetornoSandbox,
  respuestaJson,
  rotuloDeModo,
  sandboxCredencialesListas,
} from "./contrato.mjs";
import { crearBd, baseConfigurada as bdLista } from "./bd.mjs";
import {
  buscarEvento,
  buscarPorCaptura,
  buscarPorIdempotencia,
  buscarPorPaypalOrden,
  buscarPorReferencia,
  confirmarOrden,
  filaAOperacion,
  guardarPaypalOrden,
  insertarOrden,
  purgarSandbox,
  reembolsarOrden,
  registrarEvento,
  rubrosActuales,
  transicionar,
} from "./ordenes-bd.mjs";
import {
  crearReferenciaOpaca,
  hexAleatorio,
  paypalRequestIdCapturar,
  paypalRequestIdCrear,
  urlAprobacionDeOrden,
  urlAprobacionPermitida,
} from "./adaptador-paypal.mjs";
import { cartasPublicas } from "./cartas.mjs";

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

export function sandboxListo(env) {
  return sandboxCredencialesListas(env) && bdLista(env) && Boolean(origenRetornoSandbox(env));
}

export function bloqueoSandbox(env, { webhook = false } = {}) {
  if (!sandboxCredencialesListas(env)) {
    return { codigo: "sandbox_no_configurado", mensaje: TEXTOS.sandboxNoConfigurado };
  }
  if (!bdLista(env)) {
    return { codigo: "base_no_configurada", mensaje: TEXTOS.baseNoConfigurada };
  }
  if (!webhook && !origenRetornoSandbox(env)) {
    return { codigo: "sandbox_no_configurado", mensaje: TEXTOS.sandboxNoConfigurado };
  }
  return null;
}

function snapshotSandbox(rubros, cartas, extra = {}) {
  return {
    modo: "sandbox",
    rotulo: rotuloDeModo("sandbox"),
    rubros,
    cartas: cartasPublicas(cartas),
    ...extra,
  };
}

function capturaCoincide(fila, captura, merchantId) {
  if (!captura) return false;
  if (captura.moneda !== MONEDA) return false;
  if (captura.receptorId !== merchantId) return false;
  if (Math.round(Number(captura.montoBruto) * 100) !== Number(fila.monto_centavos)) return false;
  if (captura.referenciaOpaca !== fila.referencia_opaca) return false;
  return true;
}

function extraCaptura(captura) {
  const extra = {};
  if (captura?.capturaId) extra.capturaId = captura.capturaId;
  if (captura?.comision != null && Number.isFinite(captura.comision)) {
    extra.comisionCentavos = Math.round(captura.comision * 100);
  }
  if (captura?.montoNeto != null && Number.isFinite(captura.montoNeto)) {
    extra.netoCentavos = Math.round(captura.montoNeto * 100);
  }
  return extra;
}

async function aplicarCaptura(bd, fila, captura, merchantId, ahoraMs) {
  if (!capturaCoincide(fila, captura, merchantId)) {
    const actual = await transicionar(bd, fila.id, ["creada", "aprobada", "en_revision"], "discrepancia", extraCaptura(captura));
    return { fila: actual ?? fila, discrepancia: true };
  }
  const estadoPayPal = String(captura.estado ?? "").toUpperCase();
  if (estadoPayPal === "PENDING") {
    const actual = await transicionar(bd, fila.id, ["creada", "aprobada", "en_revision"], "en_revision", extraCaptura(captura));
    return { fila: actual ?? (await buscarPorPaypalOrden(bd, fila.paypal_orden_id)) ?? fila };
  }
  if (estadoPayPal === "DECLINED" || estadoPayPal === "DENIED") {
    const actual = await transicionar(bd, fila.id, ["creada", "aprobada", "en_revision"], "rechazada", extraCaptura(captura));
    return { fila: actual ?? fila };
  }
  if (estadoPayPal === "COMPLETED") {
    const folio = fila.folio || folioDemo(ahoraMs);
    const resultado = await confirmarOrden(bd, fila.id, folio, extraCaptura(captura));
    return { fila: resultado.fila ?? fila, contabilizo: resultado.contabilizo };
  }
  return { fila };
}

async function capturarFila(bd, adaptador, fila, merchantId, ahoraMs) {
  if (fila.estado === "confirmada" || fila.estado === "reembolsada" || fila.estado === "cancelada" || fila.estado === "rechazada") {
    return { fila };
  }
  if (fila.estado === "discrepancia") return { fila, discrepancia: true };
  if (!fila.paypal_orden_id) return { fila, conflicto: true };
  if (fila.estado !== "creada" && fila.estado !== "aprobada" && fila.estado !== "en_revision") {
    return { fila, conflicto: true };
  }
  const requestId = fila.paypal_request_id_capturar || paypalRequestIdCapturar(fila.paypal_orden_id);
  if (!fila.paypal_request_id_capturar) {
    await guardarPaypalOrden(bd, fila.id, fila.paypal_orden_id, requestId);
    fila = (await buscarPorPaypalOrden(bd, fila.paypal_orden_id)) ?? fila;
  }
  if (fila.estado === "creada") {
    await transicionar(bd, fila.id, ["creada"], "aprobada");
    fila = (await buscarPorPaypalOrden(bd, fila.paypal_orden_id)) ?? fila;
  }
  const captura = await adaptador.capturarOrden(fila.paypal_orden_id, {
    paypalRequestId: requestId,
    referenciaOpaca: fila.referencia_opaca,
    montoMxn: Number(fila.monto_centavos) / 100,
  });
  return aplicarCaptura(bd, fila, captura, merchantId, ahoraMs);
}

function merchantIdDe(env) {
  return String(env.PAYPAL_SANDBOX_MERCHANT_ID ?? "").trim();
}

export async function manejarSandbox(request, opciones, contexto) {
  const { env, ahoraMs, estadoCookie, adaptador } = contexto;
  const bloqueo = bloqueoSandbox(env);
  if (bloqueo) return error(503, bloqueo.codigo, bloqueo.mensaje);

  let bd;
  try {
    bd = opciones.bd ?? crearBd(env, opciones);
  } catch {
    return error(503, "base_no_configurada", TEXTOS.baseNoConfigurada);
  }

  try {
    if (request.method === "GET") {
      const url = new URL(request.url);
      const ordenId = url.searchParams.get("ordenId");
      const rubros = await rubrosActuales(bd);
      const extra = {};
      if (ordenId) {
        if (!ordenIdPayPalValido(ordenId)) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
        const fila = await buscarPorPaypalOrden(bd, ordenId);
        extra.operacion = fila ? operacionPublica(filaAOperacion(fila)) : null;
        if (fila) {
          contexto.setEstado(fila.estado);
          contexto.setRubro(fila.rubro);
        }
      }
      return respuestaJson(200, snapshotSandbox(rubros, estadoCookie.cartas, extra));
    }

    const json = contexto.json;
    const accion = String(json.accion ?? "");
    contexto.setAccion(accion);

    if (accion === "reembolsar") {
      return error(409, "reembolso_sandbox", TEXTOS.reembolsoSandbox);
    }
    if (
      accion === "resolver_orden" ||
      accion === "simular_webhook" ||
      accion === "alternar_rubro_cubierto" ||
      accion === "reiniciar_demo"
    ) {
      return error(409, "accion_no_disponible", TEXTOS.accionNoDisponible);
    }
    if (accion === "crear_orden") {
      return await crearOrdenSandbox(json, bd, adaptador, env, ahoraMs, estadoCookie, contexto);
    }
    if (accion === "capturar_orden") {
      return await capturarOrdenSandbox(json, bd, adaptador, env, ahoraMs, estadoCookie, contexto);
    }
    if (accion === "cancelar_orden") {
      return await cancelarOrdenSandbox(json, bd, estadoCookie, contexto);
    }
    if (accion === "cartas_donante" || accion === "cartas_paso") {
      return null;
    }
    return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  } catch (err) {
    if (err?.codigo === "sandbox_no_configurado") {
      return error(503, "sandbox_no_configurado", TEXTOS.sandboxNoConfigurado);
    }
    if (err?.codigo === "base_no_configurada" || err?.codigo === "base_no_disponible") {
      return error(503, err.codigo === "base_no_configurada" ? "base_no_configurada" : "error_temporal", err.codigo === "base_no_configurada" ? TEXTOS.baseNoConfigurada : TEXTOS.errorTemporal);
    }
    if (err?.codigo === "paypal_timeout") {
      return error(503, "error_temporal", TEXTOS.errorTemporal);
    }
    if (err?.codigo === "paypal_no_disponible") {
      return error(502, "paypal_no_disponible", TEXTOS.paypalNoDisponible);
    }
    return error(503, "error_temporal", TEXTOS.errorTemporal);
  }
}

async function crearOrdenSandbox(json, bd, adaptador, env, ahoraMs, estadoCookie, contexto) {
  const { rubro, montoMxn, idempotencyKey } = json;
  if (!esRubro(rubro) || !montoValido(montoMxn) || !idempotencyValida(idempotencyKey)) {
    return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  }
  contexto.setRubro(rubro);
  await purgarSandbox(bd);
  const rubros = await rubrosActuales(bd);
  if (rubros[rubro].cubierto) {
    return error(409, "rubro_cubierto", TEXTOS.rubroCubierto);
  }

  const montoCentavos = Math.round(montoMxn * 100);
  const requestId = paypalRequestIdCrear(idempotencyKey, rubro, montoCentavos);
  let fila = await buscarPorIdempotencia(bd, idempotencyKey, rubro, montoCentavos);
  if (!fila) {
    const referenciaOpaca = crearReferenciaOpaca(rubro);
    const insertada = await insertarOrden(bd, {
      referenciaOpaca,
      rubro,
      montoCentavos,
      claveIdempotencia: idempotencyKey,
      paypalRequestIdCrear: requestId,
    });
    fila = insertada.fila;
  }
  if (!fila) return error(503, "error_temporal", TEXTOS.errorTemporal);

  if (fila.paypal_orden_id) {
    const url = urlAprobacionDeOrden(fila.paypal_orden_id);
    contexto.setEstado(fila.estado);
    return respuestaJson(
      200,
      snapshotSandbox(await rubrosActuales(bd), estadoCookie.cartas, {
        duplicada: true,
        operacion: operacionPublica(filaAOperacion(fila)),
        urlAprobacion: url,
      }),
    );
  }

  const origen = origenRetornoSandbox(env);
  const creada = await adaptador.crearOrden({
    rubro: fila.rubro,
    montoMxn: Number(fila.monto_centavos) / 100,
    referenciaOpaca: fila.referencia_opaca,
    idempotencyKey,
    paypalRequestId: fila.paypal_request_id_crear,
    returnUrl: `${origen}/donaciones?paypal=retorno`,
    cancelUrl: `${origen}/donaciones?paypal=cancelado`,
  });
  if (!urlAprobacionPermitida(creada.urlAprobacion)) {
    return error(502, "paypal_no_disponible", TEXTOS.paypalNoDisponible);
  }
  fila = (await guardarPaypalOrden(bd, fila.id, creada.ordenId, paypalRequestIdCapturar(creada.ordenId))) ?? fila;
  contexto.setEstado(fila.estado);
  return respuestaJson(
    200,
    snapshotSandbox(await rubrosActuales(bd), estadoCookie.cartas, {
      operacion: operacionPublica(filaAOperacion(fila)),
      urlAprobacion: creada.urlAprobacion,
    }),
  );
}

function clienteCoincideConOrden(fila, json) {
  if (!esRubro(json.rubro) || !montoValido(json.montoMxn)) return false;
  if (json.rubro !== fila.rubro) return false;
  return Math.round(json.montoMxn * 100) === Number(fila.monto_centavos);
}

function paypalCoincideConOrden(fila, ordenPayPal) {
  if (!ordenPayPal) return false;
  if (ordenPayPal.moneda && ordenPayPal.moneda !== MONEDA) return false;
  if (Math.round(Number(ordenPayPal.montoBruto) * 100) !== Number(fila.monto_centavos)) return false;
  if (ordenPayPal.referenciaOpaca && ordenPayPal.referenciaOpaca !== fila.referencia_opaca) return false;
  return true;
}

async function capturarOrdenSandbox(json, bd, adaptador, env, ahoraMs, estadoCookie, contexto) {
  const ordenId = json.ordenId;
  if (!ordenIdPayPalValido(ordenId)) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  if (!esRubro(json.rubro) || !montoValido(json.montoMxn)) {
    return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  }
  let fila = await buscarPorPaypalOrden(bd, ordenId);
  if (!fila) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  contexto.setRubro(fila.rubro);
  if (!clienteCoincideConOrden(fila, json)) {
    contexto.setEstado(fila.estado);
    return error(409, "orden_no_coincide", TEXTOS.ordenNoCoincide);
  }
  if (fila.estado !== "creada" && fila.estado !== "aprobada" && fila.estado !== "en_revision" && fila.estado !== "confirmada") {
    contexto.setEstado(fila.estado);
    return error(409, "orden_no_capturable", TEXTOS.ordenNoCapturable);
  }
  if (fila.estado !== "confirmada") {
    const ordenPayPal = await adaptador.consultarOrden(fila.paypal_orden_id);
    if (!paypalCoincideConOrden(fila, ordenPayPal)) {
      contexto.setEstado(fila.estado);
      return error(409, "orden_no_coincide", TEXTOS.ordenNoCoincide);
    }
  }
  const resultado = await capturarFila(bd, adaptador, fila, merchantIdDe(env), ahoraMs);
  fila = resultado.fila;
  contexto.setEstado(fila.estado);
  const rubros = await rubrosActuales(bd);
  if (resultado.discrepancia || fila.estado === "discrepancia") {
    return respuestaJson(422, {
      tipo: "error",
      codigo: "discrepancia",
      mensaje: TEXTOS.discrepancia,
      modo: "sandbox",
      rotulo: rotuloDeModo("sandbox"),
      operacion: operacionPublica(filaAOperacion(fila)),
      rubros,
    });
  }
  const extra = {
    operacion: operacionPublica(filaAOperacion(fila)),
  };
  if (fila.estado === "confirmada") {
    extra.mensaje = TEXTOS.gracias;
    extra.aclaracion = TEXTOS.aclaracion;
  }
  if (fila.estado === "en_revision") extra.mensaje = TEXTOS.enRevision;
  return respuestaJson(200, snapshotSandbox(rubros, estadoCookie.cartas, extra));
}

async function cancelarOrdenSandbox(json, bd, estadoCookie, contexto) {
  const ordenId = json.ordenId;
  if (!ordenIdPayPalValido(ordenId)) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  const fila = await buscarPorPaypalOrden(bd, ordenId);
  if (!fila) return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  contexto.setRubro(fila.rubro);
  const actual = (await transicionar(bd, fila.id, ["creada", "aprobada"], "cancelada")) ?? fila;
  contexto.setEstado(actual.estado);
  return respuestaJson(
    200,
    snapshotSandbox(await rubrosActuales(bd), estadoCookie.cartas, {
      operacion: operacionPublica(filaAOperacion(actual)),
    }),
  );
}

function idsDeEvento(payload) {
  const recurso = payload?.resource ?? {};
  const related = recurso.supplementary_data?.related_ids ?? {};
  const links = Array.isArray(recurso.links) ? recurso.links : [];
  const up = links.find((enlace) => enlace.rel === "up");
  let capturaDesdeLink = "";
  if (up?.href) {
    const partes = String(up.href).split("/");
    capturaDesdeLink = partes[partes.length - 1] ?? "";
  }
  return {
    paypalOrdenId: related.order_id || (payload?.event_type === "CHECKOUT.ORDER.APPROVED" || payload?.event_type === "CHECKOUT.PAYMENT-APPROVAL.REVERSED" ? recurso.id : "") || "",
    paypalCapturaId: related.capture_id || capturaDesdeLink || (String(payload?.event_type ?? "").startsWith("PAYMENT.CAPTURE.") && payload?.event_type !== "PAYMENT.CAPTURE.REFUNDED" && payload?.event_type !== "PAYMENT.CAPTURE.REVERSED" ? recurso.id : "") || "",
    referencia: recurso.custom_id || recurso.invoice_id || recurso.purchase_units?.[0]?.custom_id || recurso.purchase_units?.[0]?.invoice_id || "",
    monto: recurso.amount?.value ?? recurso.purchase_units?.[0]?.amount?.value,
    moneda: recurso.amount?.currency_code ?? recurso.purchase_units?.[0]?.amount?.currency_code,
    receptorId: recurso.payee?.merchant_id || recurso.purchase_units?.[0]?.payee?.merchant_id || "",
  };
}

async function localizarOrden(bd, ids) {
  if (ids.paypalOrdenId) {
    const porOrden = await buscarPorPaypalOrden(bd, ids.paypalOrdenId);
    if (porOrden) return porOrden;
  }
  if (ids.referencia) {
    const porRef = await buscarPorReferencia(bd, ids.referencia);
    if (porRef) return porRef;
  }
  if (ids.paypalCapturaId) {
    const porCaptura = await buscarPorCaptura(bd, ids.paypalCapturaId);
    if (porCaptura) return porCaptura;
  }
  return null;
}

export async function manejarWebhookSandbox(request, opciones, contexto) {
  const { env, ahoraMs, adaptador } = contexto;
  const bloqueo = bloqueoSandbox(env, { webhook: true });
  if (bloqueo) return error(503, bloqueo.codigo, bloqueo.mensaje);
  if (!String(env.PAYPAL_SANDBOX_WEBHOOK_ID ?? "").trim()) {
    return error(503, "sandbox_no_configurado", TEXTOS.sandboxNoConfigurado);
  }

  let bd;
  try {
    bd = opciones.bd ?? crearBd(env, opciones);
  } catch {
    return error(503, "base_no_configurada", TEXTOS.baseNoConfigurada);
  }

  const cuerpoCrudo = contexto.cuerpoCrudo;
  let verificacion;
  try {
    verificacion = await adaptador.verificarWebhook(request.headers, cuerpoCrudo, env);
  } catch (err) {
    if (err?.codigo === "sandbox_no_configurado") {
      return error(503, "sandbox_no_configurado", TEXTOS.sandboxNoConfigurado);
    }
    return error(503, "error_temporal", TEXTOS.errorTemporal);
  }
  if (!verificacion.valido) {
    return error(400, "firma_invalida", TEXTOS.firmaWebhook);
  }

  const payload = verificacion.payload ?? {};
  const eventId = String(verificacion.eventoId ?? payload.id ?? "");
  const tipo = String(verificacion.tipo ?? payload.event_type ?? "");
  contexto.setAccion(tipo || "webhook");
  if (!eventoIdValido(eventId)) {
    return error(400, "solicitud_invalida", TEXTOS.solicitudInvalida);
  }

  try {
    if (await buscarEvento(bd, eventId)) {
      return respuestaJson(200, { duplicado: true });
    }

    const ids = idsDeEvento(payload);
    const fila = await localizarOrden(bd, ids);
    const merchantId = merchantIdDe(env);
    let respuesta;
    let resultadoEvento = fila ? "recibido" : "ignorado";

    if (!fila) {
      respuesta = respuestaJson(200, { ignorado: true });
    } else if (ids.receptorId && ids.receptorId !== merchantId) {
      contexto.setRubro(fila.rubro);
      contexto.setEstado("receptor_distinto");
      resultadoEvento = "ignorado";
      respuesta = respuestaJson(200, { ignorado: true });
    } else {
      contexto.setRubro(fila.rubro);
      let actual = fila;

      if (tipo === "CHECKOUT.ORDER.APPROVED") {
        await transicionar(bd, fila.id, ["creada"], "aprobada");
        actual = (await buscarPorPaypalOrden(bd, fila.paypal_orden_id)) ?? fila;
        const resultado = await capturarFila(bd, adaptador, actual, merchantId, ahoraMs);
        actual = resultado.fila ?? actual;
      } else if (tipo === "PAYMENT.CAPTURE.COMPLETED") {
        const captura = {
          estado: "COMPLETED",
          capturaId: ids.paypalCapturaId || payload.resource?.id,
          referenciaOpaca: ids.referencia || fila.referencia_opaca,
          moneda: ids.moneda,
          montoBruto: Number(ids.monto),
          receptorId: ids.receptorId,
        };
        const resultado = await aplicarCaptura(bd, fila, captura, merchantId, ahoraMs);
        actual = resultado.fila ?? fila;
      } else if (tipo === "PAYMENT.CAPTURE.PENDING") {
        actual = (await transicionar(bd, fila.id, ["creada", "aprobada", "en_revision"], "en_revision", { capturaId: ids.paypalCapturaId })) ?? fila;
      } else if (tipo === "PAYMENT.CAPTURE.DENIED" || tipo === "PAYMENT.CAPTURE.DECLINED") {
        actual = (await transicionar(bd, fila.id, ["creada", "aprobada", "en_revision"], "rechazada", { capturaId: ids.paypalCapturaId })) ?? fila;
      } else if (tipo === "PAYMENT.CAPTURE.REFUNDED" || tipo === "PAYMENT.CAPTURE.REVERSED") {
        const resultado = await reembolsarOrden(bd, fila.id);
        actual = resultado.fila ?? fila;
      } else if (tipo === "CHECKOUT.PAYMENT-APPROVAL.REVERSED") {
        actual = (await transicionar(bd, fila.id, ["creada", "aprobada"], "cancelada")) ?? fila;
      } else {
        contexto.setEstado(fila.estado);
        resultadoEvento = "ignorado";
        respuesta = respuestaJson(200, { ignorado: true });
      }

      if (!respuesta) {
        contexto.setEstado(actual.estado);
        respuesta = respuestaJson(200, {
          modo: "sandbox",
          rotulo: rotuloDeModo("sandbox"),
          operacion: operacionPublica(filaAOperacion(actual)),
        });
      }
    }

    const registro = await registrarEvento(bd, {
      eventId,
      tipo,
      paypalOrdenId: ids.paypalOrdenId || fila?.paypal_orden_id || null,
      paypalCapturaId: ids.paypalCapturaId || fila?.paypal_captura_id || null,
      ordenUuid: fila?.id ?? null,
      resultado: resultadoEvento,
    });
    if (registro.duplicado) {
      return respuestaJson(200, { duplicado: true });
    }
    return respuesta;
  } catch (err) {
    if (err?.codigo === "paypal_no_disponible" || err?.codigo === "paypal_timeout" || err?.codigo === "base_no_disponible") {
      return error(503, "error_temporal", TEXTOS.errorTemporal);
    }
    return error(503, "error_temporal", TEXTOS.errorTemporal);
  }
}

export async function cartasDonanteSandbox(bd, json, estadoCookie) {
  const ordenId = json.ordenId;
  if (!ordenIdPayPalValido(ordenId)) return { ok: false, respuesta: error(400, "solicitud_invalida", TEXTOS.solicitudInvalida) };
  const fila = await buscarPorPaypalOrden(bd, ordenId);
  if (!fila || fila.estado !== "confirmada") {
    return { ok: false, respuesta: error(409, "no_confirmada", TEXTOS.noConfirmada) };
  }
  return { ok: true, fila };
}
