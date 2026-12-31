import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  ESPACIO_MCC_DONACIONES,
  HOST_PAYPAL_SANDBOX,
  MONEDA,
  ORIGEN_APROBACION_SANDBOX,
  PAYPAL_TIMEOUT_MS,
  PREFIJO_RUBRO,
  RECEPTOR_SIMULADO,
  comisionDemo,
  modoPayPal,
  montoValido,
  netoDemo,
  referenciaValida,
} from "./contrato.mjs";
import { secretoEstado } from "./estado.mjs";

const cacheOauth = new Map();

export function hexAleatorio(bytes = 4) {
  return randomBytes(bytes).toString("hex").toUpperCase();
}

export function crearReferenciaOpaca(rubro) {
  const prefijo = PREFIJO_RUBRO[rubro];
  if (!prefijo) throw new Error("rubro_invalido");
  return `MCC-FOND-${prefijo}-${hexAleatorio(4)}`;
}

export function crearOrdenIdSimulado() {
  return `SIM-ORD-${hexAleatorio(4)}`;
}

export function uuidv5(espacio, nombre) {
  const ns = Buffer.from(String(espacio).replace(/-/g, ""), "hex");
  const hash = createHash("sha1").update(ns).update(String(nombre), "utf8").digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function paypalRequestIdCrear(claveIdempotencia, rubro, montoCentavos) {
  return uuidv5(ESPACIO_MCC_DONACIONES, `crear:${claveIdempotencia}:${rubro}:${montoCentavos}`);
}

export function paypalRequestIdCapturar(paypalOrdenId) {
  return uuidv5(ESPACIO_MCC_DONACIONES, `capturar:${paypalOrdenId}`);
}

export function payloadCrearOrden(entrada) {
  if (!referenciaValida(entrada.referenciaOpaca)) {
    throw new Error("referencia_invalida");
  }
  if (!montoValido(entrada.montoMxn)) {
    throw new Error("monto_invalido");
  }
  return {
    intent: "CAPTURE",
    purchase_units: [
      {
        custom_id: entrada.referenciaOpaca,
        invoice_id: entrada.referenciaOpaca,
        amount: {
          currency_code: MONEDA,
          value: entrada.montoMxn.toFixed(2),
        },
      },
    ],
  };
}

export function payloadCrearOrdenSandbox(entrada) {
  const base = payloadCrearOrden(entrada);
  return {
    intent: base.intent,
    purchase_units: base.purchase_units,
    payment_source: {
      paypal: {
        experience_context: {
          return_url: entrada.returnUrl,
          cancel_url: entrada.cancelUrl,
          user_action: "PAY_NOW",
          shipping_preference: "NO_SHIPPING",
        },
      },
    },
  };
}

export function urlAprobacionDeOrden(paypalOrdenId) {
  return `${ORIGEN_APROBACION_SANDBOX}/checkoutnow?token=${encodeURIComponent(paypalOrdenId)}`;
}

export function urlAprobacionPermitida(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin === ORIGEN_APROBACION_SANDBOX;
  } catch {
    return false;
  }
}

export function certUrlPayPalValida(valor) {
  try {
    const parsed = new URL(String(valor ?? ""));
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "paypal.com" || host.endsWith(".paypal.com");
  } catch {
    return false;
  }
}

function resultadoBase(orden, extra = {}) {
  return {
    ordenId: orden.ordenId,
    estado: extra.estado ?? orden.estado,
    referenciaOpaca: orden.referenciaOpaca,
    moneda: extra.moneda ?? MONEDA,
    montoBruto: extra.montoBruto ?? orden.montoBruto,
    comision: extra.comision ?? orden.comision,
    montoNeto: extra.montoNeto ?? orden.montoNeto,
    receptorId: extra.receptorId ?? orden.receptorId,
    capturaId: extra.capturaId ?? orden.capturaId ?? null,
    urlAprobacion: extra.urlAprobacion,
  };
}

function ordenDesdeEntrada(ordenId, entrada, estado = "CREATED") {
  return {
    ordenId,
    estado,
    referenciaOpaca: entrada.referenciaOpaca,
    montoBruto: entrada.montoMxn,
    comision: comisionDemo(entrada.montoMxn),
    montoNeto: netoDemo(entrada.montoMxn),
    receptorId: RECEPTOR_SIMULADO,
  };
}

function redondeoDistinto(monto) {
  return Math.round((monto + 1) * 100) / 100;
}

function crearAdaptadorSimulado() {
  return {
    modo: "simulado",
    async crearOrden(entrada) {
      payloadCrearOrden(entrada);
      const ordenId = crearOrdenIdSimulado();
      return resultadoBase(ordenDesdeEntrada(ordenId, entrada, "CREATED"));
    },
    async capturarOrden(ordenId, opciones = {}) {
      const entrada = {
        referenciaOpaca: opciones.referenciaOpaca,
        montoMxn: opciones.montoMxn,
      };
      if (!referenciaValida(entrada.referenciaOpaca) || !montoValido(entrada.montoMxn)) return null;
      const orden = ordenDesdeEntrada(ordenId, entrada, "CREATED");
      const escenario = opciones.escenario ?? "exito";
      if (escenario === "cancelar") return resultadoBase(orden, { estado: "VOIDED" });
      if (escenario === "rechazar") return resultadoBase(orden, { estado: "DECLINED" });
      if (escenario === "en_revision") return resultadoBase(orden, { estado: "PENDING" });
      if (escenario === "monto_incorrecto") {
        return resultadoBase(orden, { estado: "COMPLETED", montoBruto: redondeoDistinto(orden.montoBruto) });
      }
      if (escenario === "receptor_incorrecto") {
        return resultadoBase(orden, { estado: "COMPLETED", receptorId: "SIM-RECEPTOR-AJENO" });
      }
      if (escenario === "moneda_incorrecta") {
        return resultadoBase(orden, { estado: "COMPLETED", moneda: "USD" });
      }
      return resultadoBase(orden, { estado: "COMPLETED" });
    },
    async consultarOrden(ordenId, opciones = {}) {
      if (!ordenId) return null;
      if (!opciones.referenciaOpaca) return null;
      return resultadoBase(
        ordenDesdeEntrada(
          ordenId,
          { referenciaOpaca: opciones.referenciaOpaca, montoMxn: opciones.montoMxn },
          opciones.estadoPayPal ?? "CREATED",
        ),
      );
    },
    async reembolsarCaptura(capturaId) {
      return { estado: "COMPLETED", reembolsoId: `SIM-REF-${hexAleatorio(4)}`, capturaId };
    },
    async verificarWebhook(headers, cuerpoCrudo, env = process.env) {
      const firma = headers.get("x-paypal-sim-signature") ?? "";
      const secreto = secretoEstado(env);
      if (!firma || !secreto) return { valido: false };
      const esperada = createHmac("sha256", secreto).update(cuerpoCrudo).digest("hex");
      const a = Buffer.from(firma);
      const b = Buffer.from(esperada);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return { valido: false };
      let payload;
      try {
        payload = JSON.parse(cuerpoCrudo);
      } catch {
        return { valido: false };
      }
      return {
        valido: true,
        eventoId: payload?.event_id,
        tipo: payload?.event_type,
        payload,
      };
    },
  };
}

function credencialesSandbox(env) {
  return {
    clientId: String(env.PAYPAL_SANDBOX_CLIENT_ID ?? "").trim(),
    clientSecret: String(env.PAYPAL_SANDBOX_CLIENT_SECRET ?? "").trim(),
    webhookId: String(env.PAYPAL_SANDBOX_WEBHOOK_ID ?? "").trim(),
    merchantId: String(env.PAYPAL_SANDBOX_MERCHANT_ID ?? "").trim(),
  };
}

function errorCodigo(codigo) {
  const error = new Error(codigo);
  error.codigo = codigo;
  return error;
}

function montoDesdeValor(valor) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : NaN;
}

function extraerCaptura(cuerpo) {
  const unidad = cuerpo?.purchase_units?.[0] ?? {};
  const captura = unidad?.payments?.captures?.[0] ?? {};
  const breakdown = captura.seller_receivable_breakdown ?? {};
  return {
    ordenId: cuerpo?.id ?? "",
    estadoOrden: cuerpo?.status ?? "",
    capturaId: captura.id ?? "",
    estadoCaptura: captura.status ?? cuerpo?.status ?? "",
    referenciaOpaca: captura.custom_id || captura.invoice_id || unidad.custom_id || unidad.invoice_id || "",
    moneda: captura.amount?.currency_code || unidad.amount?.currency_code || "",
    montoBruto: montoDesdeValor(captura.amount?.value ?? unidad.amount?.value),
    receptorId: unidad.payee?.merchant_id || captura.payee?.merchant_id || "",
    comision: breakdown.paypal_fee?.value != null ? montoDesdeValor(breakdown.paypal_fee.value) : null,
    montoNeto: breakdown.net_amount?.value != null ? montoDesdeValor(breakdown.net_amount.value) : null,
  };
}

function extraerOrden(cuerpo) {
  const unidad = cuerpo?.purchase_units?.[0] ?? {};
  const approve = (cuerpo?.links ?? []).find((enlace) => enlace.rel === "approve" || enlace.rel === "payer-action");
  return {
    ordenId: cuerpo?.id ?? "",
    estado: cuerpo?.status ?? "",
    referenciaOpaca: unidad.custom_id || unidad.invoice_id || "",
    moneda: unidad.amount?.currency_code || "",
    montoBruto: montoDesdeValor(unidad.amount?.value),
    receptorId: unidad.payee?.merchant_id || "",
    urlAprobacion: approve?.href ?? (cuerpo?.id ? urlAprobacionDeOrden(cuerpo.id) : ""),
  };
}

function crearAdaptadorSandbox(env, opciones = {}) {
  const creds = credencialesSandbox(env);
  const fetchFn = opciones.fetch ?? globalThis.fetch;
  const listo = Boolean(creds.clientId && creds.clientSecret && creds.merchantId);
  const host = HOST_PAYPAL_SANDBOX;

  async function pedir(ruta, init) {
    let respuesta;
    try {
      respuesta = await fetchFn(`${host}${ruta}`, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(PAYPAL_TIMEOUT_MS),
      });
    } catch (err) {
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        throw errorCodigo("paypal_timeout");
      }
      throw errorCodigo("paypal_no_disponible");
    }
    return respuesta;
  }

  async function tokenOauth() {
    if (!creds.clientId || !creds.clientSecret) throw errorCodigo("sandbox_no_configurado");
    const clave = `${creds.clientId}`;
    const ahora = Date.now();
    const cached = cacheOauth.get(clave);
    if (cached && cached.expira > ahora + 15_000) return cached.token;
    const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64");
    const respuesta = await pedir("/v1/oauth2/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    if (!respuesta.ok) throw errorCodigo("paypal_no_disponible");
    let cuerpo;
    try {
      cuerpo = await respuesta.json();
    } catch {
      throw errorCodigo("paypal_no_disponible");
    }
    const token = String(cuerpo?.access_token ?? "");
    if (!token) throw errorCodigo("paypal_no_disponible");
    const ttl = Number(cuerpo?.expires_in);
    cacheOauth.set(clave, {
      token,
      expira: ahora + (Number.isFinite(ttl) ? ttl * 1000 : 300_000),
    });
    return token;
  }

  async function llamarApi(ruta, { method = "GET", requestId, body } = {}) {
    const token = await tokenOauth();
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (requestId) headers["PayPal-Request-Id"] = requestId;
    const respuesta = await pedir(ruta, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try {
      json = await respuesta.json();
    } catch {
      json = null;
    }
    return { ok: respuesta.ok, status: respuesta.status, json };
  }

  return {
    modo: "sandbox",
    listo,
    host,
    merchantId: creds.merchantId,
    async crearOrden(entrada) {
      if (!listo) throw errorCodigo("sandbox_no_configurado");
      const payload = payloadCrearOrdenSandbox(entrada);
      const requestId =
        entrada.paypalRequestId ||
        paypalRequestIdCrear(entrada.idempotencyKey, entrada.rubro, Math.round(entrada.montoMxn * 100));
      const resultado = await llamarApi("/v2/checkout/orders", {
        method: "POST",
        requestId,
        body: payload,
      });
      if (!resultado.ok || !resultado.json?.id) throw errorCodigo("paypal_no_disponible");
      const orden = extraerOrden(resultado.json);
      if (!urlAprobacionPermitida(orden.urlAprobacion)) throw errorCodigo("paypal_no_disponible");
      return resultadoBase(
        {
          ordenId: orden.ordenId,
          estado: orden.estado,
          referenciaOpaca: orden.referenciaOpaca || entrada.referenciaOpaca,
          montoBruto: Number.isFinite(orden.montoBruto) ? orden.montoBruto : entrada.montoMxn,
          comision: comisionDemo(entrada.montoMxn),
          montoNeto: netoDemo(entrada.montoMxn),
          receptorId: orden.receptorId || creds.merchantId,
        },
        { urlAprobacion: orden.urlAprobacion, estado: orden.estado || "CREATED" },
      );
    },
    async capturarOrden(ordenId, extra = {}) {
      if (!listo) throw errorCodigo("sandbox_no_configurado");
      const requestId = extra.paypalRequestId || paypalRequestIdCapturar(ordenId);
      const resultado = await llamarApi(`/v2/checkout/orders/${encodeURIComponent(ordenId)}/capture`, {
        method: "POST",
        requestId,
        body: {},
      });
      if (resultado.status === 404) return null;
      if (!resultado.ok || !resultado.json) throw errorCodigo("paypal_no_disponible");
      const captura = extraerCaptura(resultado.json);
      return resultadoBase(
        {
          ordenId: captura.ordenId || ordenId,
          estado: captura.estadoCaptura,
          referenciaOpaca: captura.referenciaOpaca,
          montoBruto: captura.montoBruto,
          comision: captura.comision,
          montoNeto: captura.montoNeto,
          receptorId: captura.receptorId,
          capturaId: captura.capturaId,
        },
        { estado: captura.estadoCaptura, capturaId: captura.capturaId, moneda: captura.moneda },
      );
    },
    async consultarOrden(ordenId) {
      if (!listo) throw errorCodigo("sandbox_no_configurado");
      const resultado = await llamarApi(`/v2/checkout/orders/${encodeURIComponent(ordenId)}`);
      if (resultado.status === 404) return null;
      if (!resultado.ok || !resultado.json) throw errorCodigo("paypal_no_disponible");
      const orden = extraerOrden(resultado.json);
      return resultadoBase(
        {
          ordenId: orden.ordenId,
          estado: orden.estado,
          referenciaOpaca: orden.referenciaOpaca,
          montoBruto: orden.montoBruto,
          comision: null,
          montoNeto: null,
          receptorId: orden.receptorId,
        },
        { urlAprobacion: orden.urlAprobacion, estado: orden.estado, moneda: orden.moneda },
      );
    },
    async reembolsarCaptura() {
      throw errorCodigo("reembolso_sandbox");
    },
    async verificarWebhook(headers, cuerpoCrudo) {
      if (!creds.clientId || !creds.clientSecret) {
        throw errorCodigo("sandbox_no_configurado");
      }
      if (!creds.webhookId) {
        throw errorCodigo("sandbox_no_configurado");
      }
      const authAlgo = headers.get("paypal-auth-algo") ?? "";
      const certUrl = headers.get("paypal-cert-url") ?? "";
      const transmissionId = headers.get("paypal-transmission-id") ?? "";
      const transmissionSig = headers.get("paypal-transmission-sig") ?? "";
      const transmissionTime = headers.get("paypal-transmission-time") ?? "";
      if (!authAlgo || !certUrl || !transmissionId || !transmissionSig || !transmissionTime) {
        return { valido: false };
      }
      if (!certUrlPayPalValida(certUrl)) return { valido: false };
      let evento;
      try {
        evento = JSON.parse(cuerpoCrudo);
      } catch {
        return { valido: false };
      }
      const token = await tokenOauth();
      const cuerpoVerificacion =
        `{"auth_algo":${JSON.stringify(authAlgo)},` +
        `"cert_url":${JSON.stringify(certUrl)},` +
        `"transmission_id":${JSON.stringify(transmissionId)},` +
        `"transmission_sig":${JSON.stringify(transmissionSig)},` +
        `"transmission_time":${JSON.stringify(transmissionTime)},` +
        `"webhook_id":${JSON.stringify(creds.webhookId)},` +
        `"webhook_event":${cuerpoCrudo}}`;
      const respuesta = await pedir("/v1/notifications/verify-webhook-signature", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: cuerpoVerificacion,
      });
      if (respuesta.status === 400 || respuesta.status === 422) return { valido: false };
      if (!respuesta.ok) throw errorCodigo("paypal_no_disponible");
      let json;
      try {
        json = await respuesta.json();
      } catch {
        throw errorCodigo("paypal_no_disponible");
      }
      if (json?.verification_status !== "SUCCESS") return { valido: false };
      return {
        valido: true,
        eventoId: evento?.id,
        tipo: evento?.event_type,
        payload: evento,
      };
    },
  };
}

export function crearAdaptador(env = process.env, opciones = {}) {
  const modo = modoPayPal(env);
  if (modo === "sandbox") return crearAdaptadorSandbox(env, opciones);
  if (modo === "simulado") return crearAdaptadorSimulado();
  const error = new Error("cobros_reales_bloqueados");
  error.codigo = "cobros_reales_bloqueados";
  throw error;
}

export function firmarWebhookSimulado(cuerpoCrudo, env = process.env) {
  return createHmac("sha256", secretoEstado(env)).update(cuerpoCrudo).digest("hex");
}

export function vaciarCacheOauth() {
  cacheOauth.clear();
}
