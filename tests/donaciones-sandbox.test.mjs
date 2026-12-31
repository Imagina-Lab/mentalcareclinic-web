import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { manejarDonaciones, manejarWebhook } from "../server/donaciones/manejar.mjs";
import {
  payloadCrearOrdenSandbox,
  paypalRequestIdCapturar,
  paypalRequestIdCrear,
  uuidv5,
  vaciarCacheOauth,
} from "../server/donaciones/adaptador-paypal.mjs";
import {
  ESPACIO_MCC_DONACIONES,
  RETENCION_SANDBOX_DIAS,
  ROTULO_SANDBOX,
} from "../server/donaciones/contrato.mjs";
import { RUBROS_INICIALES } from "../server/donaciones/contrato.mjs";

const ORIGEN = "https://mentalcareclinic-web-git-feat-donaciones-sandbox-imagina-lab.vercel.app";
const HOST = "mentalcareclinic-web-git-feat-donaciones-sandbox-imagina-lab.vercel.app";
const RAMA = "mentalcareclinic-web-git-feat-donaciones-sandbox-imagina-lab.vercel.app";
const MERCHANT = "SANDBOXMERCHANT1";
const ORDEN_PP = "5O190127TN364715T";
const CAPTURA_PP = "3C679366HH908993F";

function entorno(extra = {}) {
  return {
    PAYPAL_MODE: "sandbox",
    PAYPAL_SANDBOX_CLIENT_ID: "sandbox-client-id",
    PAYPAL_SANDBOX_CLIENT_SECRET: "sandbox-client-secret",
    PAYPAL_SANDBOX_WEBHOOK_ID: "WEBHOOKID1",
    PAYPAL_SANDBOX_MERCHANT_ID: MERCHANT,
    DONACIONES_DATABASE_URL: "postgresql://usuario:clave@localhost/donaciones",
    DONACIONES_SIM_SECRET: "secreto-demo-donaciones",
    VERCEL_ENV: "preview",
    VERCEL_BRANCH_URL: RAMA,
    ...extra,
  };
}

function pedido(cuerpo, extra = {}) {
  const headers = {
    host: HOST,
    origin: ORIGEN,
    "content-type": "application/json",
    "sec-fetch-site": "same-origin",
    ...extra.headers,
  };
  const method = extra.method ?? (cuerpo ? "POST" : "GET");
  return new Request(`https://${HOST}/api/donaciones${extra.query ?? ""}`, {
    method,
    headers,
    body: method === "GET" || method === "HEAD" ? undefined : (extra.body ?? JSON.stringify(cuerpo)),
  });
}

function pedidoWebhook(cuerpo, extra = {}) {
  const texto = extra.body ?? JSON.stringify(cuerpo);
  const headers = {
    host: HOST,
    "content-type": "application/json",
    "paypal-auth-algo": extra.authAlgo ?? "SHA256withRSA",
    "paypal-cert-url": extra.certUrl ?? "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1",
    "paypal-transmission-id": extra.transmissionId ?? "tx-1",
    "paypal-transmission-sig": extra.transmissionSig ?? "sig-1",
    "paypal-transmission-time": extra.transmissionTime ?? "2026-12-30T00:00:00Z",
    ...extra.headers,
  };
  return new Request(`https://${HOST}/api/donaciones-webhook`, {
    method: extra.method ?? "POST",
    headers,
    body: extra.method === "GET" ? undefined : texto,
  });
}

function unico() {
  const error = new Error("duplicate key");
  error.code = "23505";
  error.codigo = "23505";
  return error;
}

function crearBdMemoria() {
  const ordenes = [];
  const eventos = [];
  const inserts = [];
  const consultas = [];

  function ahora() {
    return new Date().toISOString();
  }

  function choca(fila, exceptoId) {
    return ordenes.some((otra) => {
      if (exceptoId && otra.id === exceptoId) return false;
      return (
        otra.referencia_opaca === fila.referencia_opaca ||
        (otra.clave_idempotencia === fila.clave_idempotencia &&
          otra.rubro === fila.rubro &&
          otra.monto_centavos === fila.monto_centavos) ||
        otra.paypal_request_id_crear === fila.paypal_request_id_crear ||
        (fila.paypal_request_id_capturar && otra.paypal_request_id_capturar === fila.paypal_request_id_capturar) ||
        (fila.paypal_orden_id && otra.paypal_orden_id === fila.paypal_orden_id) ||
        (fila.paypal_captura_id && otra.paypal_captura_id === fila.paypal_captura_id) ||
        (fila.folio && otra.folio === fila.folio)
      );
    });
  }

  const bd = {
    ordenes,
    eventos,
    inserts,
    consultas,
    fallarActualizacion: false,
    async query(texto, params = []) {
      consultas.push({ texto, params: [...params] });
      const sql = texto.replace(/\s+/g, " ").trim().toLowerCase();
      if (bd.fallarActualizacion && sql.startsWith("update ordenes")) {
        bd.fallarActualizacion = false;
        const error = new Error("base_no_disponible");
        error.codigo = "base_no_disponible";
        throw error;
      }

      if (sql.startsWith("delete from eventos_webhook")) {
        return [];
      }
      if (sql.startsWith("delete from ordenes")) {
        return [];
      }
      if (sql.startsWith("insert into ordenes")) {
        const fila = {
          id: params[0],
          entorno: "sandbox",
          referencia_opaca: params[1],
          rubro: params[2],
          monto_centavos: params[3],
          moneda: params[4],
          clave_idempotencia: params[5],
          paypal_request_id_crear: params[6],
          paypal_request_id_capturar: null,
          paypal_orden_id: null,
          paypal_captura_id: null,
          estado: "creada",
          contabilizada: false,
          folio: null,
          comision_centavos: null,
          neto_centavos: null,
          creada_en: ahora(),
          actualizada_en: ahora(),
        };
        inserts.push({ tabla: "ordenes", fila: { ...fila }, params: [...params], sql: texto });
        if (choca(fila)) throw unico();
        ordenes.push(fila);
        return [{ ...fila }];
      }
      if (sql.includes("from ordenes where clave_idempotencia")) {
        return ordenes
          .filter(
            (fila) =>
              fila.clave_idempotencia === params[0] && fila.rubro === params[1] && fila.monto_centavos === params[2],
          )
          .map((fila) => ({ ...fila }));
      }
      if (sql.includes("from ordenes where paypal_orden_id")) {
        return ordenes.filter((fila) => fila.paypal_orden_id === params[0]).map((fila) => ({ ...fila }));
      }
      if (sql.includes("from ordenes where referencia_opaca")) {
        return ordenes.filter((fila) => fila.referencia_opaca === params[0]).map((fila) => ({ ...fila }));
      }
      if (sql.includes("from ordenes where paypal_captura_id")) {
        return ordenes.filter((fila) => fila.paypal_captura_id === params[0]).map((fila) => ({ ...fila }));
      }
      if (sql.includes("from ordenes where id")) {
        return ordenes.filter((fila) => fila.id === params[0]).map((fila) => ({ ...fila }));
      }
      if (sql.startsWith("select * from ordenes order by")) {
        return ordenes.map((fila) => ({ ...fila }));
      }
      if (sql.includes("set paypal_orden_id")) {
        const fila = ordenes.find((item) => item.id === params[0]);
        if (!fila) return [];
        const siguiente = {
          ...fila,
          paypal_orden_id: params[1],
          paypal_request_id_capturar: fila.paypal_request_id_capturar || params[2],
        };
        if (choca(siguiente, fila.id)) throw unico();
        Object.assign(fila, siguiente, { actualizada_en: ahora() });
        return [{ ...fila }];
      }
      if (sql.includes("set estado = 'confirmada'")) {
        const fila = ordenes.find((item) => item.id === params[0]);
        if (!fila) return [];
        if (fila.contabilizada || !["creada", "aprobada", "en_revision"].includes(fila.estado)) return [];
        const siguiente = {
          ...fila,
          estado: "confirmada",
          contabilizada: true,
          folio: params[1],
          paypal_captura_id: params[2] || fila.paypal_captura_id,
          comision_centavos: params[3] ?? fila.comision_centavos,
          neto_centavos: params[4] ?? fila.neto_centavos,
        };
        if (choca(siguiente, fila.id)) throw unico();
        Object.assign(fila, siguiente, { actualizada_en: ahora() });
        return [{ ...fila }];
      }
      if (sql.includes("set estado = 'reembolsada'")) {
        const fila = ordenes.find((item) => item.id === params[0]);
        if (!fila || fila.estado !== "confirmada") return [];
        fila.estado = "reembolsada";
        fila.actualizada_en = ahora();
        return [{ ...fila }];
      }
      if (sql.includes("set estado = $3")) {
        const fila = ordenes.find((item) => item.id === params[0]);
        if (!fila) return [];
        const esperados = params[1];
        if (!esperados.includes(fila.estado)) return [];
        const siguiente = {
          ...fila,
          estado: params[2],
          paypal_captura_id: params[3] || fila.paypal_captura_id,
          comision_centavos: params[4] ?? fila.comision_centavos,
          neto_centavos: params[5] ?? fila.neto_centavos,
        };
        if (choca(siguiente, fila.id)) throw unico();
        Object.assign(fila, siguiente, { actualizada_en: ahora() });
        return [{ ...fila }];
      }
      if (sql.includes("from eventos_webhook where event_id")) {
        return eventos.filter((evento) => evento.event_id === params[0]).map((evento) => ({ event_id: evento.event_id }));
      }
      if (sql.startsWith("insert into eventos_webhook")) {
        inserts.push({ tabla: "eventos_webhook", params: [...params], sql: texto });
        if (eventos.some((evento) => evento.event_id === params[0])) return [];
        const evento = {
          event_id: params[0],
          tipo: params[1],
          paypal_orden_id: params[2],
          paypal_captura_id: params[3],
          orden_id: params[4],
          resultado: params[5],
        };
        eventos.push(evento);
        return [{ event_id: evento.event_id }];
      }
      throw new Error(`sql no simulada: ${texto}`);
    },
  };
  return bd;
}

function crearFetchPayPal(estado = {}) {
  const llamadas = [];
  const ordenes = estado.ordenes ?? new Map();
  let creadas = 0;
  let verificacion = estado.verificacion ?? "SUCCESS";
  let fallarRed = Boolean(estado.fallarRed);
  let fallarVerify = Boolean(estado.fallarVerify);
  let verifyStatus = estado.verifyStatus ?? 200;
  let timeout = Boolean(estado.timeout);

  async function fetchMock(url, init = {}) {
    const destino = String(url);
    llamadas.push({
      url: destino,
      method: init.method ?? "GET",
      headers: init.headers ?? {},
      body: init.body ?? "",
    });
    if (timeout) {
      const error = new Error("timeout");
      error.name = "TimeoutError";
      throw error;
    }
    if (fallarRed) throw new Error("red");
    if (!destino.startsWith("https://api-m.sandbox.paypal.com")) {
      throw new Error("host no sandbox");
    }
    if (destino.endsWith("/v1/oauth2/token")) {
      return Response.json({ access_token: "tok-sandbox", expires_in: 300 });
    }
    if (destino.endsWith("/v2/checkout/orders") && (init.method ?? "GET") === "POST") {
      const payload = JSON.parse(init.body);
      creadas += 1;
      const id = estado.siguienteOrden ?? (creadas === 1 ? ORDEN_PP : `SANDBOXORD${String(creadas).padStart(2, "0")}`);
      const orden = {
        id,
        status: "CREATED",
        purchase_units: payload.purchase_units,
        links: [{ rel: "approve", href: `https://www.sandbox.paypal.com/checkoutnow?token=${id}` }],
      };
      ordenes.set(id, { payload, orden, capturas: 0 });
      return Response.json(orden);
    }
    const consulta = destino.match(/\/v2\/checkout\/orders\/([^/]+)$/);
    if (consulta && (init.method ?? "GET") === "GET") {
      const id = decodeURIComponent(consulta[1]);
      const guardada = ordenes.get(id);
      if (!guardada) return new Response("no", { status: 404 });
      const unidad = guardada.payload?.purchase_units?.[0] ?? {};
      return Response.json({
        id,
        status: "APPROVED",
        purchase_units: [
          {
            custom_id: estado.referenciaConsulta ?? unidad.custom_id,
            invoice_id: estado.referenciaConsulta ?? unidad.invoice_id,
            amount: {
              currency_code: estado.monedaConsulta ?? unidad.amount?.currency_code ?? "MXN",
              value: estado.montoConsulta ?? unidad.amount?.value,
            },
            payee: { merchant_id: MERCHANT },
          },
        ],
        links: [{ rel: "approve", href: `https://www.sandbox.paypal.com/checkoutnow?token=${id}` }],
      });
    }
    const captura = destino.match(/\/v2\/checkout\/orders\/([^/]+)\/capture$/);
    if (captura && (init.method ?? "GET") === "POST") {
      const id = decodeURIComponent(captura[1]);
      const guardada = ordenes.get(id);
      const unidad = guardada?.payload?.purchase_units?.[0] ?? {};
      const monto = estado.montoCaptura ?? unidad.amount?.value ?? "100.00";
      const moneda = estado.monedaCaptura ?? "MXN";
      const receptor = estado.receptorCaptura ?? MERCHANT;
      const referencia = estado.referenciaCaptura ?? unidad.custom_id;
      const status = estado.estadoCaptura ?? "COMPLETED";
      if (guardada) guardada.capturas += 1;
      return Response.json({
        id,
        status,
        purchase_units: [
          {
            custom_id: referencia,
            invoice_id: referencia,
            payee: { merchant_id: receptor },
            payments: {
              captures: [
                {
                  id: CAPTURA_PP,
                  status,
                  custom_id: referencia,
                  invoice_id: referencia,
                  amount: { currency_code: moneda, value: monto },
                  seller_receivable_breakdown: {
                    paypal_fee: { currency_code: "MXN", value: "8.00" },
                    net_amount: { currency_code: "MXN", value: "92.00" },
                  },
                },
              ],
            },
          },
        ],
        payment_source: {
          paypal: {
            email_address: "pagador-no-guardar",
            name: { given_name: "Nombre", surname: "Pagador" },
            account_id: "PAYERIDNO",
          },
        },
      });
    }
    if (destino.includes("/v1/notifications/verify-webhook-signature")) {
      if (fallarVerify) throw new Error("verify");
      if (estado.estadoVerify) return new Response("firma", { status: estado.estadoVerify });
      if (verifyStatus !== 200) return new Response("no", { status: verifyStatus });
      return Response.json({ verification_status: verificacion });
    }
    return new Response("no", { status: 404 });
  }

  return {
    fetch: fetchMock,
    llamadas,
    ordenes,
    setVerificacion(valor) {
      verificacion = valor;
    },
    setFallarRed(valor) {
      fallarRed = valor;
    },
    setFallarVerify(valor) {
      fallarVerify = valor;
    },
    setVerifyStatus(valor) {
      verifyStatus = valor;
    },
    setTimeoutFallo(valor) {
      timeout = valor;
    },
  };
}

function sesion(env, bd, paypal) {
  vaciarCacheOauth();
  const logs = [];
  const opciones = {
    env,
    bd,
    fetch: paypal.fetch,
    registrar(linea) {
      logs.push(linea);
    },
  };
  return {
    logs,
    opciones,
    llamar(cuerpo, extra = {}) {
      return manejarDonaciones(pedido(cuerpo, extra), opciones);
    },
    webhook(cuerpo, extra = {}) {
      return manejarWebhook(pedidoWebhook(cuerpo, extra), opciones);
    },
  };
}

async function jsonDe(respuesta) {
  return respuesta.json();
}

function eventoCaptura(tipo, extra = {}) {
  return {
    id: extra.id ?? "WH-EVENTO-CAPTURA-1",
    event_type: tipo,
    resource: {
      id: extra.capturaId ?? CAPTURA_PP,
      custom_id: extra.referencia,
      invoice_id: extra.referencia,
      amount: { currency_code: extra.moneda ?? "MXN", value: extra.monto ?? "100.00" },
      payee: { merchant_id: extra.receptorId ?? MERCHANT },
      supplementary_data: { related_ids: { order_id: extra.ordenId ?? ORDEN_PP, capture_id: extra.capturaId ?? CAPTURA_PP } },
    },
  };
}

test("UUID v5 determinístico y PayPal-Request-Id distinto por tipo", () => {
  const a = paypalRequestIdCrear("clave-idem-001", "valoraciones", 15000);
  const b = paypalRequestIdCrear("clave-idem-001", "valoraciones", 15000);
  const distinto = paypalRequestIdCrear("clave-idem-001", "tratamientos", 20000);
  const c = paypalRequestIdCapturar(ORDEN_PP);
  assert.equal(a, b);
  assert.notEqual(a, distinto);
  assert.notEqual(a, c);
  assert.equal(a, uuidv5(ESPACIO_MCC_DONACIONES, "crear:clave-idem-001:valoraciones:15000"));
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("GET sandbox devuelve modo y rótulo del servidor", async () => {
  const s = sesion(entorno(), crearBdMemoria(), crearFetchPayPal());
  const respuesta = await s.llamar(null, { method: "GET" });
  assert.equal(respuesta.status, 200);
  const cuerpo = await jsonDe(respuesta);
  assert.equal(cuerpo.modo, "sandbox");
  assert.equal(cuerpo.rotulo, ROTULO_SANDBOX);
  assert.equal(cuerpo.rotulo, "Sandbox · Sin cargos reales");
});

test("crear_orden sandbox envía payload mínimo y URL de aprobación", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const respuesta = await s.llamar({
    accion: "crear_orden",
    rubro: "valoraciones",
    montoMxn: 100,
    idempotencyKey: "crear-sandbox-0001",
  });
  assert.equal(respuesta.status, 200);
  const cuerpo = await jsonDe(respuesta);
  assert.equal(cuerpo.operacion.estado, "creada");
  assert.equal(cuerpo.urlAprobacion.startsWith("https://www.sandbox.paypal.com"), true);
  const crear = paypal.llamadas.find((item) => item.url.endsWith("/v2/checkout/orders"));
  assert.ok(crear);
  assert.equal(crear.headers["PayPal-Request-Id"], paypalRequestIdCrear("crear-sandbox-0001", "valoraciones", 10000));
  const payload = JSON.parse(crear.body);
  assert.deepEqual(Object.keys(payload).sort(), ["intent", "payment_source", "purchase_units"]);
  assert.equal(payload.intent, "CAPTURE");
  assert.equal(payload.purchase_units[0].amount.currency_code, "MXN");
  assert.match(payload.purchase_units[0].custom_id, /^MCC-FOND-VA-[0-9A-F]{8}$/);
  assert.equal(payload.purchase_units[0].invoice_id, payload.purchase_units[0].custom_id);
  assert.equal(
    payload.payment_source.paypal.experience_context.return_url,
    `https://${RAMA}/donaciones?paypal=retorno`,
  );
  assert.equal(
    payload.payment_source.paypal.experience_context.cancel_url,
    `https://${RAMA}/donaciones?paypal=cancelado`,
  );
  const serial = JSON.stringify(payload);
  assert.equal(serial.includes("payer"), false);
  assert.equal(serial.includes("email"), false);
  assert.equal(bd.ordenes.length, 1);
});

test("doble clic en crear_orden reusa PayPal-Request-Id y una sola fila", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const cuerpo = {
    accion: "crear_orden",
    rubro: "tratamientos",
    montoMxn: 80,
    idempotencyKey: "crear-doble-clic-01",
  };
  const primera = await jsonDe(await s.llamar(cuerpo));
  const segunda = await jsonDe(await s.llamar(cuerpo));
  assert.equal(primera.operacion.id, segunda.operacion.id);
  assert.equal(primera.urlAprobacion, segunda.urlAprobacion);
  assert.equal(segunda.duplicada, true);
  assert.equal(bd.ordenes.length, 1);
  const creates = paypal.llamadas.filter((item) => item.url.endsWith("/v2/checkout/orders") && item.method === "POST");
  assert.equal(creates.length, 1);
  assert.equal(creates[0].headers["PayPal-Request-Id"], paypalRequestIdCrear("crear-doble-clic-01", "tratamientos", 8000));
});

test("captura repetida contabiliza una sola vez", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-captura-rep-1",
    }),
  );
  const primera = await jsonDe(
    await s.llamar({ accion: "capturar_orden", ordenId: creada.operacion.id, rubro: "valoraciones", montoMxn: 100 }),
  );
  const segunda = await jsonDe(
    await s.llamar({ accion: "capturar_orden", ordenId: creada.operacion.id, rubro: "valoraciones", montoMxn: 100 }),
  );
  assert.equal(primera.operacion.estado, "confirmada");
  assert.match(primera.operacion.folio, /^DEMO-/);
  assert.equal(segunda.operacion.estado, "confirmada");
  assert.equal(primera.rubros.valoraciones.saldo, RUBROS_INICIALES.valoraciones.saldo + 100);
  assert.equal(segunda.rubros.valoraciones.saldo, primera.rubros.valoraciones.saldo);
  const captures = paypal.llamadas.filter((item) => item.url.includes("/capture"));
  assert.equal(captures.length, 1);
  assert.equal(captures[0].headers["PayPal-Request-Id"], paypalRequestIdCapturar(creada.operacion.id));
  assert.equal(bd.ordenes.filter((fila) => fila.contabilizada).length, 1);
});

test("discrepancia de monto no suma saldo", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal({ montoCaptura: "101.00" });
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-discrepancia-1",
    }),
  );
  const captura = await s.llamar({
    accion: "capturar_orden",
    ordenId: creada.operacion.id,
    rubro: "valoraciones",
    montoMxn: 100,
  });
  assert.equal(captura.status, 422);
  const cuerpo = await jsonDe(captura);
  assert.equal(cuerpo.operacion.estado, "discrepancia");
  assert.equal(cuerpo.rubros.valoraciones.saldo, RUBROS_INICIALES.valoraciones.saldo);
});

test("una captura en USD termina en discrepancia y no suma saldo", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal({ monedaCaptura: "USD" });
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-moneda-usd-01",
    }),
  );
  const captura = await s.llamar({
    accion: "capturar_orden",
    ordenId: creada.operacion.id,
    rubro: "valoraciones",
    montoMxn: 100,
  });
  assert.equal(captura.status, 422);
  const cuerpo = await jsonDe(captura);
  assert.equal(cuerpo.codigo, "discrepancia");
  assert.equal(cuerpo.operacion.estado, "discrepancia");
  assert.equal(bd.ordenes[0].contabilizada, false);
  assert.equal(cuerpo.rubros.valoraciones.saldo, RUBROS_INICIALES.valoraciones.saldo);
});

test("webhook firma válida, inválida, duplicada y error transitorio", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-webhook-firma1",
    }),
  );
  const evento = eventoCaptura("PAYMENT.CAPTURE.COMPLETED", {
    referencia: bd.ordenes[0].referencia_opaca,
    ordenId: creada.operacion.id,
  });

  paypal.setVerificacion("FAILURE");
  const invalida = await s.webhook(evento);
  assert.equal(invalida.status, 400);
  paypal.setVerificacion("SUCCESS");

  const sinCabeceras = await manejarWebhook(
    new Request(`https://${HOST}/api/donaciones-webhook`, {
      method: "POST",
      headers: { host: HOST, "content-type": "application/json" },
      body: JSON.stringify(evento),
    }),
    s.opciones,
  );
  assert.equal(sinCabeceras.status, 400);

  const buena = await s.webhook(evento);
  assert.equal(buena.status, 200);
  const cuerpo = await jsonDe(buena);
  assert.equal(cuerpo.operacion.estado, "confirmada");

  const duplicada = await s.webhook(evento);
  assert.equal(duplicada.status, 200);
  assert.equal((await jsonDe(duplicada)).duplicado, true);
  assert.equal(bd.ordenes[0].contabilizada, true);
  const saldo = (await jsonDe(await s.llamar(null, { method: "GET" }))).rubros.valoraciones.saldo;
  assert.equal(saldo, RUBROS_INICIALES.valoraciones.saldo + 100);

  paypal.setFallarVerify(true);
  const temporal = await s.webhook({ ...evento, id: "WH-EVENTO-CAPTURA-2" });
  assert.equal(temporal.status, 503);
});

test("un 503 del webhook no marca el evento como duplicado y el reintento confirma", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-webhook-reintento",
    }),
  );
  const evento = eventoCaptura("PAYMENT.CAPTURE.COMPLETED", {
    id: "WH-EVENTO-REINTENTO-1",
    referencia: bd.ordenes[0].referencia_opaca,
    ordenId: creada.operacion.id,
  });
  bd.fallarActualizacion = true;
  const caida = await s.webhook(evento);
  assert.equal(caida.status, 503);
  assert.equal(bd.eventos.length, 0);
  assert.equal(bd.ordenes[0].contabilizada, false);

  const reintento = await s.webhook(evento);
  assert.equal(reintento.status, 200);
  const cuerpo = await jsonDe(reintento);
  assert.equal(cuerpo.duplicado, undefined);
  assert.equal(cuerpo.operacion.estado, "confirmada");
  assert.equal(bd.ordenes[0].contabilizada, true);
  assert.equal(bd.eventos.length, 1);
});

test("la verificación de firma envía el cuerpo crudo y un 400 de PayPal es firma inválida", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  await s.llamar({
    accion: "crear_orden",
    rubro: "valoraciones",
    montoMxn: 100,
    idempotencyKey: "crear-webhook-crudo-01",
  });
  const crudo = `{"event_type":"PAYMENT.CAPTURE.COMPLETED","id":"WH-EVENTO-CRUDO-1","resource":{"id":"${CAPTURA_PP}","custom_id":"${bd.ordenes[0].referencia_opaca}","amount":{"currency_code":"MXN","value":"100.00"},"payee":{"merchant_id":"${MERCHANT}"},"supplementary_data":{"related_ids":{"order_id":"${ORDEN_PP}"}}}}`;
  const buena = await s.webhook(null, { body: crudo });
  assert.equal(buena.status, 200);
  const verificacion = paypal.llamadas.find((llamada) => llamada.url.includes("/v1/notifications/verify-webhook-signature"));
  assert.equal(verificacion.body.includes(`"webhook_event":${crudo}`), true);

  const paypal400 = crearFetchPayPal({ estadoVerify: 400 });
  const s400 = sesion(entorno(), crearBdMemoria(), paypal400);
  const invalida = await s400.webhook(eventoCaptura("PAYMENT.CAPTURE.COMPLETED"));
  assert.equal(invalida.status, 400);
});

test("webhook CHECKOUT.ORDER.APPROVED captura con el mismo Request-Id", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "donde_mas_se_necesite",
      montoMxn: 50,
      idempotencyKey: "crear-approved-wh-01",
    }),
  );
  const evento = {
    id: "WH-ORDER-APPROVED-1",
    event_type: "CHECKOUT.ORDER.APPROVED",
    resource: { id: creada.operacion.id, custom_id: bd.ordenes[0].referencia_opaca },
  };
  const respuesta = await s.webhook(evento);
  assert.equal(respuesta.status, 200);
  assert.equal((await jsonDe(respuesta)).operacion.estado, "confirmada");
  const captures = paypal.llamadas.filter((item) => item.url.includes("/capture"));
  assert.equal(captures[0].headers["PayPal-Request-Id"], paypalRequestIdCapturar(creada.operacion.id));
});

test("los otros eventos de Sandbox actualizan el estado", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal({ estadoCaptura: "PENDING" });
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 70,
      idempotencyKey: "crear-eventos-varios1",
    }),
  );
  const pending = await s.webhook(
    eventoCaptura("PAYMENT.CAPTURE.PENDING", {
      id: "WH-PENDING-1",
      referencia: bd.ordenes[0].referencia_opaca,
      ordenId: creada.operacion.id,
      monto: "70.00",
    }),
  );
  assert.equal((await jsonDe(pending)).operacion.estado, "en_revision");

  const denied = await s.webhook(
    eventoCaptura("PAYMENT.CAPTURE.DENIED", {
      id: "WH-DENIED-1",
      referencia: bd.ordenes[0].referencia_opaca,
      ordenId: creada.operacion.id,
      monto: "70.00",
    }),
  );
  assert.equal((await jsonDe(denied)).operacion.estado, "rechazada");
});

test("reembolso y reversa por webhook y reembolsar responde 409", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-reembolso-wh-1",
    }),
  );
  await s.llamar({ accion: "capturar_orden", ordenId: creada.operacion.id, rubro: "valoraciones", montoMxn: 100 });
  const reembolsar = await s.llamar({
    accion: "reembolsar",
    ordenId: creada.operacion.id,
    idempotencyKey: "reembolsar-sandbox-1",
  });
  assert.equal(reembolsar.status, 409);

  const refund = await s.webhook({
    id: "WH-REFUND-1",
    event_type: "PAYMENT.CAPTURE.REFUNDED",
    resource: {
      id: "REFUND1",
      custom_id: bd.ordenes[0].referencia_opaca,
      links: [{ rel: "up", href: `https://api.sandbox.paypal.com/v2/payments/captures/${CAPTURA_PP}` }],
    },
  });
  assert.equal(refund.status, 200);
  assert.equal((await jsonDe(refund)).operacion.estado, "reembolsada");
  const saldo = (await jsonDe(await s.llamar(null, { method: "GET" }))).rubros.valoraciones.saldo;
  assert.equal(saldo, RUBROS_INICIALES.valoraciones.saldo);

  const otra = crearBdMemoria();
  const paypal2 = crearFetchPayPal();
  const s2 = sesion(entorno(), otra, paypal2);
  const creada2 = await jsonDe(
    await s2.llamar({
      accion: "crear_orden",
      rubro: "tratamientos",
      montoMxn: 40,
      idempotencyKey: "crear-cancel-rev-001",
    }),
  );
  const reversed = await s2.webhook({
    id: "WH-APPROVAL-REV-1",
    event_type: "CHECKOUT.PAYMENT-APPROVAL.REVERSED",
    resource: { id: creada2.operacion.id },
  });
  assert.equal((await jsonDe(reversed)).operacion.estado, "cancelada");
});

test("candados de producción, host, modo inválido y variables faltantes", async () => {
  const casos = [
    entorno({ VERCEL_ENV: "production" }),
    entorno({ PAYPAL_MODE: "live" }),
    entorno({ PAYPAL_MODE: "production" }),
    entorno({ PAYPAL_SANDBOX_CLIENT_ID: "" }),
    entorno({ PAYPAL_SANDBOX_CLIENT_SECRET: "" }),
    entorno({ PAYPAL_SANDBOX_WEBHOOK_ID: "" }),
    entorno({ PAYPAL_SANDBOX_MERCHANT_ID: "" }),
    entorno({ DONACIONES_DATABASE_URL: "" }),
    entorno({ VERCEL_BRANCH_URL: "" }),
  ];
  for (const env of casos) {
    const s = sesion(env, crearBdMemoria(), crearFetchPayPal());
    const get = await s.llamar(null, { method: "GET" });
    assert.equal(get.status, 503, JSON.stringify(env.PAYPAL_MODE));
    const cuerpo = await jsonDe(get);
    assert.equal(typeof cuerpo.codigo, "string");
    assert.equal(JSON.stringify(cuerpo).includes("sandbox-client-secret"), false);
    assert.equal(JSON.stringify(cuerpo).includes("postgresql://"), false);
    assert.equal("stack" in cuerpo, false);
  }
  const host = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { host: "www.mentalcareclinic.com", origin: "https://www.mentalcareclinic.com" } }),
    { env: entorno(), bd: crearBdMemoria(), fetch: crearFetchPayPal().fetch, registrar() {} },
  );
  assert.equal(host.status, 503);

  const hookSinWebhook = await manejarWebhook(pedidoWebhook({ id: "WH-1", event_type: "X", resource: {} }), {
    env: entorno({ PAYPAL_SANDBOX_WEBHOOK_ID: "" }),
    bd: crearBdMemoria(),
    fetch: crearFetchPayPal().fetch,
    registrar() {},
  });
  assert.equal(hookSinWebhook.status, 503);
  const cuerpoHook = await jsonDe(hookSinWebhook);
  assert.equal(cuerpoHook.codigo, "sandbox_no_configurado");
});

test("acciones de simulación no están disponibles en sandbox", async () => {
  const s = sesion(entorno(), crearBdMemoria(), crearFetchPayPal());
  for (const accion of ["resolver_orden", "simular_webhook", "alternar_rubro_cubierto", "reiniciar_demo"]) {
    const respuesta = await s.llamar({ accion, rubro: "valoraciones" });
    assert.equal(respuesta.status, 409);
    assert.equal((await jsonDe(respuesta)).codigo, "accion_no_disponible");
  }
});

test("cancelar_orden marca cancelada sin capturar", async () => {
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), crearBdMemoria(), paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 30,
      idempotencyKey: "crear-cancelar-0001",
    }),
  );
  const cancelada = await jsonDe(await s.llamar({ accion: "cancelar_orden", ordenId: creada.operacion.id }));
  assert.equal(cancelada.operacion.estado, "cancelada");
  assert.equal(paypal.llamadas.some((item) => item.url.includes("/capture")), false);
});

test("no persiste datos del pagador y el SQL no los declara", async () => {
  const sql = await readFile(new URL("../db/donaciones/001_inicial.sql", import.meta.url), "utf8");
  const down = await readFile(new URL("../db/donaciones/001_inicial.down.sql", import.meta.url), "utf8");
  for (const prohibido of ["payer_id", "correo", "email", "nombre", "payer", "ip_address", "salud"]) {
    assert.equal(sql.toLowerCase().includes(prohibido), false, prohibido);
  }
  assert.match(sql, /referencia_opaca text not null unique/);
  assert.match(sql, /unique \(clave_idempotencia, rubro, monto_centavos\)/);
  assert.match(sql, /paypal_request_id_crear text not null unique/);
  assert.match(sql, /paypal_orden_id text unique/);
  assert.match(sql, /paypal_captura_id text unique/);
  assert.match(sql, /event_id text primary key/);
  assert.match(down, /drop table if exists eventos_webhook/);
  assert.match(down, /drop table if exists ordenes/);

  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-pii-sandbox-1",
    }),
  );
  await s.llamar({ accion: "capturar_orden", ordenId: creada.operacion.id, rubro: "valoraciones", montoMxn: 100 });
  const serialInserts = JSON.stringify(bd.inserts);
  const serialOrdenes = JSON.stringify(bd.ordenes);
  for (const prohibido of ["payer_id", "pagador-no-guardar", "PAYERIDNO"]) {
    assert.equal(serialInserts.includes(prohibido), false, prohibido);
    assert.equal(serialOrdenes.includes(prohibido), false, prohibido);
  }
  for (const linea of s.logs) {
    const registro = JSON.parse(linea);
    assert.deepEqual(Object.keys(registro).sort(), ["accion", "codigo", "estado", "evento", "ms", "rubro"]);
    assert.equal(linea.includes("pagador-no-guardar"), false);
    assert.equal(linea.includes("sandbox-client-secret"), false);
    assert.equal(linea.includes("postgresql://"), false);
    assert.equal(linea.includes("x-vercel-protection-bypass"), false);
  }
});

test("purga usa la constante de 30 días y el código no lee Live ni otras URL", async () => {
  assert.equal(RETENCION_SANDBOX_DIAS, 30);
  const bd = crearBdMemoria();
  const s = sesion(entorno(), bd, crearFetchPayPal());
  await s.llamar({
    accion: "crear_orden",
    rubro: "valoraciones",
    montoMxn: 20,
    idempotencyKey: "crear-purga-dias-001",
  });
  const purgas = bd.consultas.filter((item) => item.texto.toLowerCase().includes("make_interval"));
  assert.equal(purgas.length >= 2, true);
  assert.equal(purgas.every((item) => item.params[0] === 30), true);

  const archivos = [];
  for (const nombre of await readdir(new URL("../server/donaciones/", import.meta.url))) {
    archivos.push(`server/donaciones/${nombre}`);
  }
  archivos.push("scripts/donaciones/migrar.mjs", "server/donaciones/bd.mjs");
  for (const archivo of archivos) {
    const fuente = await readFile(new URL(`../${archivo}`, import.meta.url), "utf8");
    assert.equal(fuente.includes("PAYPAL_LIVE_"), false, archivo);
    assert.equal(fuente.includes("DONACIONES_AWS_"), false, archivo);
    assert.equal(fuente.includes("DONACIONES_NEON_AUTH_"), false, archivo);
    assert.equal(fuente.includes("DONACIONES_NEON_AI_GATEWAY_"), false, archivo);
    if (archivo === "server/donaciones/bd.mjs" || archivo === "scripts/donaciones/migrar.mjs") {
      assert.equal(fuente.includes("DONACIONES_DATABASE_URL"), true, archivo);
    }
  }
});

test("payloadCrearOrdenSandbox no incluye datos personales", () => {
  const payload = payloadCrearOrdenSandbox({
    referenciaOpaca: "MCC-FOND-VA-A1B2C3D4",
    montoMxn: 10,
    returnUrl: `https://${RAMA}/donaciones?paypal=retorno`,
    cancelUrl: `https://${RAMA}/donaciones?paypal=cancelado`,
  });
  assert.deepEqual(Object.keys(payload).sort(), ["intent", "payment_source", "purchase_units"]);
});

test("modo simulado sigue respondiendo sin base ni PayPal", async () => {
  const respuesta = await manejarDonaciones(pedido(null, { method: "GET" }), {
    env: {
      PAYPAL_MODE: "simulado",
      DONACIONES_SIM_SECRET: "secreto-demo-donaciones",
      VERCEL_ENV: "preview",
    },
    registrar() {},
  });
  assert.equal(respuesta.status, 200);
  const cuerpo = await jsonDe(respuesta);
  assert.equal(cuerpo.modo, "simulado");
});

test("error de base en webhook responde 503", async () => {
  const bd = {
    async query() {
      throw new Error("caida");
    },
  };
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const respuesta = await s.webhook({
    id: "WH-BD-CAIDA-1",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: { id: CAPTURA_PP },
  });
  assert.equal(respuesta.status, 503);
});

test("captura en USD responde 422 discrepancia y no suma saldo", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal({ monedaCaptura: "USD" });
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-usd-discrepa-1",
    }),
  );
  const captura = await s.llamar({
    accion: "capturar_orden",
    ordenId: creada.operacion.id,
    rubro: "valoraciones",
    montoMxn: 100,
  });
  assert.equal(captura.status, 422);
  const cuerpo = await jsonDe(captura);
  assert.equal(cuerpo.codigo, "discrepancia");
  assert.equal(cuerpo.operacion.estado, "discrepancia");
  assert.equal(cuerpo.rubros.valoraciones.saldo, RUBROS_INICIALES.valoraciones.saldo);
});

test("un 503 no marca el evento como duplicado y el reintento confirma", async () => {
  const bd = crearBdMemoria();
  const original = bd.query.bind(bd);
  let fallos = 1;
  bd.query = async (texto, params) => {
    if (fallos && /set estado = 'confirmada'/.test(texto)) {
      fallos -= 1;
      throw new Error("caida");
    }
    return original(texto, params);
  };
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-reintento-503-1",
    }),
  );
  const evento = eventoCaptura("PAYMENT.CAPTURE.COMPLETED", {
    id: "WH-REINTENTO-503-1",
    referencia: bd.ordenes[0].referencia_opaca,
    ordenId: creada.operacion.id,
  });
  const primero = await s.webhook(evento);
  assert.equal(primero.status, 503);
  assert.equal(bd.eventos.length, 0);
  assert.equal(bd.ordenes[0].contabilizada, false);

  const segundo = await s.webhook(evento);
  assert.equal(segundo.status, 200);
  const cuerpo = await jsonDe(segundo);
  assert.equal(cuerpo.operacion.estado, "confirmada");
  assert.equal(bd.ordenes[0].contabilizada, true);

  const tercero = await s.webhook(evento);
  assert.equal(tercero.status, 200);
  assert.equal((await jsonDe(tercero)).duplicado, true);
  const saldo = (await jsonDe(await s.llamar(null, { method: "GET" }))).rubros.valoraciones.saldo;
  assert.equal(saldo, RUBROS_INICIALES.valoraciones.saldo + 100);
});

test("la verificación envía el cuerpo crudo y 400/422 de PayPal son firma inválida", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  await s.llamar({
    accion: "crear_orden",
    rubro: "valoraciones",
    montoMxn: 100,
    idempotencyKey: "crear-crudo-firma-01",
  });
  const crudo =
    '{ "id" : "WH-CRUDO-ESPACIOS-1", "event_type" : "PAYMENT.CAPTURE.COMPLETED", "resource" : { "id" : "' +
    CAPTURA_PP +
    '", "custom_id" : "' +
    bd.ordenes[0].referencia_opaca +
    '", "amount" : { "currency_code" : "MXN", "value" : "100.00" }, "payee" : { "merchant_id" : "' +
    MERCHANT +
    '" }, "supplementary_data" : { "related_ids" : { "order_id" : "' +
    ORDEN_PP +
    '" } } } }';
  const buena = await manejarWebhook(pedidoWebhook(null, { body: crudo }), s.opciones);
  assert.equal(buena.status, 200);
  const verify = paypal.llamadas.find((item) => item.url.includes("/v1/notifications/verify-webhook-signature"));
  assert.ok(verify);
  assert.equal(verify.body.includes(`"webhook_event":${crudo}`), true);
  assert.equal(verify.body.includes(crudo), true);

  paypal.setVerifyStatus(400);
  const mala400 = await s.webhook({
    id: "WH-VERIFY-400",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: { id: CAPTURA_PP },
  });
  assert.equal(mala400.status, 400);

  paypal.setVerifyStatus(422);
  const mala422 = await s.webhook({
    id: "WH-VERIFY-422",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: { id: CAPTURA_PP },
  });
  assert.equal(mala422.status, 400);
});

test("timeout de PayPal responde 503", async () => {
  const paypal = crearFetchPayPal({ timeout: true });
  const s = sesion(entorno(), crearBdMemoria(), paypal);
  const respuesta = await s.llamar({
    accion: "crear_orden",
    rubro: "valoraciones",
    montoMxn: 40,
    idempotencyKey: "crear-timeout-paypal1",
  });
  assert.equal(respuesta.status, 503);
  const cuerpo = await jsonDe(respuesta);
  assert.equal(cuerpo.codigo, "error_temporal");
});

test("webhook con merchant_id distinto no confirma y sin variable responde 503", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 100,
      idempotencyKey: "crear-merchant-malo-1",
    }),
  );
  const ajeno = await s.webhook(
    eventoCaptura("PAYMENT.CAPTURE.COMPLETED", {
      id: "WH-MERCHANT-AJENO-1",
      referencia: bd.ordenes[0].referencia_opaca,
      ordenId: creada.operacion.id,
      receptorId: "OTROMERCHANT99",
    }),
  );
  assert.equal(ajeno.status, 200);
  assert.equal((await jsonDe(ajeno)).ignorado, true);
  assert.equal(bd.ordenes[0].estado, "creada");
  assert.equal(bd.ordenes[0].contabilizada, false);
  for (const linea of s.logs) {
    assert.equal(linea.includes("OTROMERCHANT99"), false);
  }

  const sinMerchant = await manejarWebhook(
    pedidoWebhook({
      id: "WH-SIN-MERCHANT",
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      resource: { id: CAPTURA_PP },
    }),
    {
      env: entorno({ PAYPAL_SANDBOX_MERCHANT_ID: "" }),
      bd: crearBdMemoria(),
      fetch: crearFetchPayPal().fetch,
      registrar() {},
    },
  );
  assert.equal(sinMerchant.status, 503);
  assert.equal((await jsonDe(sinMerchant)).codigo, "sandbox_no_configurado");
});

test("hostProduccion cubre mentalcareclinic.com y subdominios, no sufijos ajenos", async () => {
  for (const host of ["mentalcareclinic.com", "www.mentalcareclinic.com", "app.mentalcareclinic.com"]) {
    const respuesta = await manejarDonaciones(
      pedido(null, { method: "GET", headers: { host, origin: `https://${host}` } }),
      { env: entorno(), bd: crearBdMemoria(), fetch: crearFetchPayPal().fetch, registrar() {} },
    );
    assert.equal(respuesta.status, 503, host);
  }
  const ajeno = await manejarDonaciones(
    pedido(null, {
      method: "GET",
      headers: { host: "evilmentalcareclinic.com", origin: "https://evilmentalcareclinic.com" },
    }),
    { env: entorno(), bd: crearBdMemoria(), fetch: crearFetchPayPal().fetch, registrar() {} },
  );
  assert.equal(ajeno.status, 200);
});

test("misma clave con otro monto y destino crea una orden nueva", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const clave = "crear-h3-edicion-001";
  const primera = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 150,
      idempotencyKey: clave,
    }),
  );
  assert.equal(primera.operacion.rubro, "valoraciones");
  assert.equal(primera.operacion.monto, 150);

  const segunda = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "tratamientos",
      montoMxn: 200,
      idempotencyKey: clave,
    }),
  );
  assert.equal(segunda.operacion.rubro, "tratamientos");
  assert.equal(segunda.operacion.monto, 200);
  assert.notEqual(segunda.operacion.id, primera.operacion.id);
  assert.equal(bd.ordenes.length, 2);

  const repetida = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "tratamientos",
      montoMxn: 200,
      idempotencyKey: clave,
    }),
  );
  assert.equal(repetida.duplicada, true);
  assert.equal(repetida.operacion.id, segunda.operacion.id);
  assert.equal(bd.ordenes.length, 2);
});

test("H3: URL ajena o respuesta perdida no reutiliza la orden de 150", async () => {
  for (const caso of ["url-ajena", "red-perdida"]) {
    const bd = crearBdMemoria();
    const paypal = crearFetchPayPal();
    const s = sesion(entorno(), bd, paypal);
    const clave = `crear-h3-${caso}-01`;
    const creada = await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 150,
      idempotencyKey: clave,
    });
    assert.equal(creada.status, 200);
    const cuerpoCreada = await jsonDe(creada);
    if (caso === "url-ajena") {
      assert.equal(cuerpoCreada.urlAprobacion.startsWith("https://www.sandbox.paypal.com"), true);
    }

    const editada = await jsonDe(
      await s.llamar({
        accion: "crear_orden",
        rubro: "tratamientos",
        montoMxn: 200,
        idempotencyKey: clave,
      }),
    );
    assert.equal(editada.operacion.rubro, "tratamientos");
    assert.equal(editada.operacion.monto, 200);
    assert.notEqual(editada.operacion.id, cuerpoCreada.operacion.id);
    assert.equal(
      bd.ordenes.some((fila) => fila.rubro === "valoraciones" && fila.monto_centavos === 15000 && fila.paypal_orden_id === editada.operacion.id),
      false,
    );

    const capturaVieja = await s.llamar({
      accion: "capturar_orden",
      ordenId: cuerpoCreada.operacion.id,
      rubro: "tratamientos",
      montoMxn: 200,
    });
    assert.equal(capturaVieja.status, 409);
    assert.equal((await jsonDe(capturaVieja)).codigo, "orden_no_coincide");
    assert.equal(paypal.llamadas.some((item) => item.url.includes("/capture")), false);

    const capturaNueva = await jsonDe(
      await s.llamar({
        accion: "capturar_orden",
        ordenId: editada.operacion.id,
        rubro: "tratamientos",
        montoMxn: 200,
      }),
    );
    assert.equal(capturaNueva.operacion.estado, "confirmada");
    assert.equal(capturaNueva.operacion.rubro, "tratamientos");
    assert.equal(capturaNueva.operacion.monto, 200);
  }
});

test("captura con monto o destino distinto responde 409 y no llama a PayPal capture", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal();
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 150,
      idempotencyKey: "crear-captura-mismatch1",
    }),
  );
  const montoMal = await s.llamar({
    accion: "capturar_orden",
    ordenId: creada.operacion.id,
    rubro: "valoraciones",
    montoMxn: 200,
  });
  assert.equal(montoMal.status, 409);
  assert.equal((await jsonDe(montoMal)).codigo, "orden_no_coincide");

  const rubroMal = await s.llamar({
    accion: "capturar_orden",
    ordenId: creada.operacion.id,
    rubro: "tratamientos",
    montoMxn: 150,
  });
  assert.equal(rubroMal.status, 409);
  assert.equal((await jsonDe(rubroMal)).codigo, "orden_no_coincide");
  assert.equal(paypal.llamadas.some((item) => item.url.includes("/capture")), false);
  assert.equal(bd.ordenes[0].estado, "creada");
});

test("captura si PayPal devuelve otro monto responde 409 sin capturar", async () => {
  const bd = crearBdMemoria();
  const paypal = crearFetchPayPal({ montoConsulta: "999.00" });
  const s = sesion(entorno(), bd, paypal);
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 150,
      idempotencyKey: "crear-paypal-mismatch1",
    }),
  );
  const captura = await s.llamar({
    accion: "capturar_orden",
    ordenId: creada.operacion.id,
    rubro: "valoraciones",
    montoMxn: 150,
  });
  assert.equal(captura.status, 409);
  assert.equal((await jsonDe(captura)).codigo, "orden_no_coincide");
  assert.equal(paypal.llamadas.some((item) => item.url.includes("/capture")), false);
});
