import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { GET, POST, PUT } from "../api/donaciones.ts";
import { POST as POST_WEBHOOK, GET as GET_WEBHOOK } from "../api/donaciones-webhook.ts";
import { payloadCrearOrden, firmarWebhookSimulado, crearAdaptador } from "../server/donaciones/adaptador-paypal.mjs";
import { COOKIE_MAX_BYTES, RUBROS_INICIALES } from "../server/donaciones/contrato.mjs";
import { manejarDonaciones, manejarWebhook } from "../server/donaciones/manejar.mjs";
import { firmarEstado, secretoEstado, tamanoToken, verificarEstado } from "../server/donaciones/estado.mjs";

const ORIGEN = "https://mentalcareclinic-web-git-feat-donaciones-sandbox-imagina-lab.vercel.app";
const HOST = "mentalcareclinic-web-git-feat-donaciones-sandbox-imagina-lab.vercel.app";

function entorno(extra = {}) {
  return {
    PAYPAL_MODE: "simulado",
    DONACIONES_SIM_SECRET: "secreto-demo-donaciones",
    VERCEL_ENV: "preview",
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
  const env = extra.env ?? entorno();
  const headers = {
    host: HOST,
    "content-type": "application/json",
    "x-paypal-sim-signature": extra.firma ?? firmarWebhookSimulado(texto, env),
    ...extra.headers,
  };
  return new Request(`https://${HOST}/api/donaciones-webhook`, {
    method: extra.method ?? "POST",
    headers,
    body: extra.method === "GET" ? undefined : texto,
  });
}

function sesion(env = entorno()) {
  let token = "";
  const logs = [];
  const opciones = {
    env,
    registrar(linea) {
      logs.push(linea);
    },
  };
  function tomarToken(respuesta) {
    const cabecera = respuesta.headers.get("x-donaciones-estado");
    if (cabecera) return cabecera;
    const cookie = respuesta.headers.get("set-cookie") ?? "";
    const hallado = cookie.match(/mcc_donaciones_demo=([^;]+)/);
    return hallado?.[1] ?? "";
  }
  async function llamar(cuerpo, extra = {}) {
    const headers = { ...(extra.headers ?? {}) };
    if (token) headers["x-donaciones-estado"] = token;
    const respuesta = await manejarDonaciones(pedido(cuerpo, { ...extra, headers }), opciones);
    const nuevo = tomarToken(respuesta);
    if (nuevo) token = nuevo;
    return respuesta;
  }
  async function webhook(cuerpo, extra = {}) {
    const headers = { ...(extra.headers ?? {}) };
    if (token) headers["x-donaciones-estado"] = token;
    const respuesta = await manejarWebhook(pedidoWebhook(cuerpo, { ...extra, env, headers }), opciones);
    const nuevo = tomarToken(respuesta);
    if (nuevo) token = nuevo;
    return respuesta;
  }
  return {
    llamar,
    webhook,
    logs,
    token: () => token,
    setToken(valor) {
      token = valor;
    },
  };
}

async function jsonDe(respuesta) {
  return respuesta.json();
}

function invariante(cuerpo) {
  for (const rubro of Object.keys(RUBROS_INICIALES)) {
    const inicial = RUBROS_INICIALES[rubro].saldo;
    const confirmadas = cuerpo.operaciones
      .filter((op) => op.rubro === rubro && (op.estado === "confirmada" || op.estado === "reembolsada") && op.folio)
      .reduce((suma, op) => suma + (op.estado === "confirmada" ? op.monto : 0), 0);
    const reembolsadas = 0;
    const esperado = Math.round((inicial + confirmadas - reembolsadas) * 100) / 100;
    assert.equal(cuerpo.rubros[rubro].saldo, esperado, rubro);
  }
}

test("candado live/production y VERCEL_ENV=production responden 503", async () => {
  for (const env of [
    entorno({ PAYPAL_MODE: "live" }),
    entorno({ PAYPAL_MODE: "production" }),
    entorno({ PAYPAL_MODE: "prod" }),
    entorno({ VERCEL_ENV: "production" }),
  ]) {
    const get = await manejarDonaciones(pedido(null, { method: "GET" }), { env, registrar() {} });
    assert.equal(get.status, 503);
    assert.equal(get.headers.get("cache-control"), "no-store");
    assert.equal(get.headers.get("x-robots-tag"), "noindex");
    const post = await manejarDonaciones(
      pedido({ accion: "reiniciar_demo" }),
      { env, registrar() {} },
    );
    assert.equal(post.status, 503);
    const hook = await manejarWebhook(
      pedidoWebhook({ event_id: "WH-1", event_type: "PAYMENT.CAPTURE.COMPLETED", resource: {} }, { env }),
      { env, registrar() {} },
    );
    assert.equal(hook.status, 503);
  }
  const hostProd = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { host: "mentalcareclinic.com", origin: "https://mentalcareclinic.com" } }),
    { env: entorno(), registrar() {} },
  );
  assert.equal(hostProd.status, 503);
});

test("PAYPAL_MODE vacío opera en simulado y GET entrega saldos iniciales", async () => {
  const s = sesion(entorno({ PAYPAL_MODE: "" }));
  const respuesta = await s.llamar(null, { method: "GET" });
  assert.equal(respuesta.status, 200);
  const cuerpo = await jsonDe(respuesta);
  assert.equal(cuerpo.modo, "simulado");
  assert.deepEqual(cuerpo.rubros.valoraciones, { saldo: 2000, meta: 5000, cubierto: false });
  assert.deepEqual(cuerpo.rubros.tratamientos, { saldo: 3500, meta: 8000, cubierto: false });
  assert.deepEqual(cuerpo.rubros.estancia_residencial, { saldo: 4500, meta: 10000, cubierto: false });
  assert.deepEqual(cuerpo.rubros.donde_mas_se_necesite, { saldo: 1500, meta: 10000, cubierto: false });
  assert.equal(respuesta.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(respuesta.headers.get("x-content-type-options"), "nosniff");
});

test("cookie firmada < 3.2 KiB y firma adulterada rechazada", async () => {
  const s = sesion();
  const inicio = await s.llamar(null, { method: "GET" });
  const cookie = inicio.headers.get("set-cookie") ?? "";
  assert.match(cookie, /mcc_donaciones_demo=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\/api\/donaciones/);
  const token = s.token();
  assert.ok(tamanoToken(token) < COOKIE_MAX_BYTES);
  assert.ok(tamanoToken(token) < 3.2 * 1024);

  for (let i = 0; i < 10; i += 1) {
    const creada = await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 10 + i,
      idempotencyKey: `crear-cookie-${i}-xxxx`,
    });
    assert.equal(creada.status, 200);
  }
  assert.ok(tamanoToken(s.token()) < COOKIE_MAX_BYTES);
  const diez = await jsonDe(await s.llamar(null, { method: "GET" }));
  assert.equal(diez.operaciones.length, 10);

  const secreto = secretoEstado(entorno());
  const ok = verificarEstado(s.token(), secreto);
  assert.equal(ok.ok, true);

  const partes = s.token().split(".");
  const adulterado = `${partes[0]}x.${partes[1]}`;
  const mala = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { "x-donaciones-estado": adulterado } }),
    { env: entorno(), registrar() {} },
  );
  assert.equal(mala.status, 400);
  assert.equal((await jsonDe(mala)).codigo, "estado_invalido");

  const firmaMala = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { cookie: `mcc_donaciones_demo=${adulterado}` } }),
    { env: entorno(), registrar() {} },
  );
  assert.equal(firmaMala.status, 400);
});

test("Origin, Referer y Sec-Fetch-Site en /api/donaciones", async () => {
  const env = entorno({ VERCEL_URL: "preview.vercel.app" });
  const mismo = await manejarDonaciones(pedido(null, { method: "GET" }), { env, registrar() {} });
  assert.equal(mismo.status, 200);

  const preview = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { origin: "https://preview.vercel.app" } }),
    { env, registrar() {} },
  );
  assert.equal(preview.status, 200);

  const referer = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { origin: "", referer: "https://mentalcareclinic-web-git-feat-donaciones-sandbox-imagina-lab.vercel.app/donaciones" } }),
    { env, registrar() {} },
  );
  assert.equal(referer.status, 200);

  const ajeno = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { origin: "https://otro.example" } }),
    { env, registrar() {} },
  );
  assert.equal(ajeno.status, 403);

  const cruzado = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { "sec-fetch-site": "cross-site" } }),
    { env, registrar() {} },
  );
  assert.equal(cruzado.status, 403);

  const sinNada = await manejarDonaciones(
    pedido(null, { method: "GET", headers: { origin: "", referer: "" } }),
    { env, registrar() {} },
  );
  assert.equal(sinNada.status, 403);
});

test("X-PayPal-Sim-Signature autentica el webhook y rechaza firma inválida", async () => {
  const s = sesion();
  await s.llamar(null, { method: "GET" });
  const cuerpo = {
    event_id: "WH-FIRMA-1",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: { ordenId: "SIM-ORD-00000000", monto: 10, moneda: "MXN", receptorId: "SIM-RECEPTOR-MCC" },
  };
  const mala = await s.webhook(cuerpo, { firma: "00" });
  assert.equal(mala.status, 401);
  const buena = await s.webhook(cuerpo);
  assert.equal(buena.status, 200);
});

test("apartado 08: cuatro destinos, éxito, cancelación, rechazo, revisión, webhook, doble clic, duplicado, discrepancia, reembolso e invariante", async () => {
  const s = sesion();
  await s.llamar(null, { method: "GET" });

  const destinos = [
    ["valoraciones", 100],
    ["tratamientos", 120],
    ["estancia_residencial", 130],
    ["donde_mas_se_necesite", 140],
  ];
  const creadas = [];
  for (const [rubro, monto] of destinos) {
    const respuesta = await s.llamar({
      accion: "crear_orden",
      rubro,
      montoMxn: monto,
      idempotencyKey: `crear-${rubro}-0001`,
    });
    assert.equal(respuesta.status, 200);
    const cuerpo = await jsonDe(respuesta);
    assert.match(cuerpo.operacion.ref, /^MCC-FOND-(VA|TR|ER|DM)-[0-9A-F]{8}$/);
    assert.equal(cuerpo.operacion.estado, "creada");
    creadas.push(cuerpo.operacion);
  }

  const exito = await s.llamar({
    accion: "resolver_orden",
    ordenId: creadas[0].id,
    idempotencyKey: "resolver-exito-0001",
    resultado: "exito",
  });
  assert.equal(exito.status, 200);
  const cuerpoExito = await jsonDe(exito);
  assert.equal(cuerpoExito.operacion.estado, "confirmada");
  assert.match(cuerpoExito.operacion.folio, /^DEMO-\d{8}-[0-9A-F]{4}$/);
  assert.equal(cuerpoExito.mensaje, "Gracias por apoyar el acceso al cuidado de la salud mental");
  assert.equal(cuerpoExito.aclaracion, "Esta prueba no generó un cargo ni tiene efectos fiscales");
  assert.equal(cuerpoExito.rubros.valoraciones.saldo, 2100);

  const doble = await s.llamar({
    accion: "resolver_orden",
    ordenId: creadas[0].id,
    idempotencyKey: "resolver-exito-0001",
    resultado: "exito",
  });
  assert.equal(doble.status, 200);
  const cuerpoDoble = await jsonDe(doble);
  assert.equal(cuerpoDoble.duplicada, true);
  assert.equal(cuerpoDoble.operacion.folio, cuerpoExito.operacion.folio);
  assert.equal(cuerpoDoble.rubros.valoraciones.saldo, 2100);

  const cancelar = await s.llamar({
    accion: "resolver_orden",
    ordenId: creadas[1].id,
    idempotencyKey: "resolver-cancel-0001",
    resultado: "cancelar",
  });
  assert.equal((await jsonDe(cancelar)).operacion.estado, "cancelada");

  const rechazar = await s.llamar({
    accion: "resolver_orden",
    ordenId: creadas[2].id,
    idempotencyKey: "resolver-reject-0001",
    resultado: "rechazar",
  });
  const cuerpoRechazo = await jsonDe(rechazar);
  assert.equal(cuerpoRechazo.operacion.estado, "rechazada");
  assert.equal(cuerpoRechazo.rubros.tratamientos.saldo, 3500);
  assert.equal(cuerpoRechazo.rubros.estancia_residencial.saldo, 4500);

  const revision = await s.llamar({
    accion: "resolver_orden",
    ordenId: creadas[3].id,
    idempotencyKey: "resolver-review-0001",
    resultado: "en_revision",
  });
  const cuerpoRevision = await jsonDe(revision);
  assert.equal(cuerpoRevision.operacion.estado, "en_revision");
  assert.equal(cuerpoRevision.mensaje, "Aportación en revisión");
  assert.equal(cuerpoRevision.rubros.donde_mas_se_necesite.saldo, 1500);

  const consulta = await s.llamar(null, { method: "GET", query: `?ordenId=${creadas[3].id}` });
  assert.equal((await jsonDe(consulta)).operacion.estado, "en_revision");

  const tardio = await s.webhook({
    event_id: "WH-TARDE-1",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      ordenId: creadas[3].id,
      monto: 140,
      moneda: "MXN",
      receptorId: "SIM-RECEPTOR-MCC",
    },
  });
  assert.equal(tardio.status, 200);
  const cuerpoTardio = await jsonDe(tardio);
  assert.equal(cuerpoTardio.operacion.estado, "confirmada");
  assert.match(cuerpoTardio.operacion.folio, /^DEMO-\d{8}-[0-9A-F]{4}$/);
  assert.equal(cuerpoTardio.rubros.donde_mas_se_necesite.saldo, 1640);

  const duplicado = await s.webhook({
    event_id: "WH-TARDE-1",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      ordenId: creadas[3].id,
      monto: 140,
      moneda: "MXN",
      receptorId: "SIM-RECEPTOR-MCC",
    },
  });
  assert.equal(duplicado.status, 200);
  assert.equal((await jsonDe(duplicado)).duplicado, true);
  const despuesDup = await jsonDe(await s.llamar(null, { method: "GET" }));
  assert.equal(despuesDup.rubros.donde_mas_se_necesite.saldo, 1640);

  const otra = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "tratamientos",
      montoMxn: 50,
      idempotencyKey: "crear-trat-disc-01",
    }),
  );
  const montoMal = await s.llamar({
    accion: "resolver_orden",
    ordenId: otra.operacion.id,
    idempotencyKey: "resolver-monto-mal-1",
    resultado: "monto_incorrecto",
  });
  assert.equal(montoMal.status, 422);
  const cuerpoMonto = await jsonDe(montoMal);
  assert.equal(cuerpoMonto.codigo, "discrepancia");
  assert.equal(cuerpoMonto.operacion.estado, "discrepancia");
  assert.equal(cuerpoMonto.rubros.tratamientos.saldo, 3500);

  const otra2 = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "tratamientos",
      montoMxn: 55,
      idempotencyKey: "crear-trat-disc-02",
    }),
  );
  const receptorMal = await s.llamar({
    accion: "resolver_orden",
    ordenId: otra2.operacion.id,
    idempotencyKey: "resolver-recep-mal1",
    resultado: "receptor_incorrecto",
  });
  assert.equal(receptorMal.status, 422);
  assert.equal((await jsonDe(receptorMal)).rubros.tratamientos.saldo, 3500);

  const otra3 = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "estancia_residencial",
      montoMxn: 60,
      idempotencyKey: "crear-estan-hook-01",
    }),
  );
  await s.llamar({
    accion: "resolver_orden",
    ordenId: otra3.operacion.id,
    idempotencyKey: "resolver-estan-rev-1",
    resultado: "en_revision",
  });
  const monedaMal = await s.webhook({
    event_id: "WH-MONEDA-1",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      ordenId: otra3.operacion.id,
      monto: 60,
      moneda: "USD",
      receptorId: "SIM-RECEPTOR-MCC",
    },
  });
  assert.equal(monedaMal.status, 422);

  const reembolsoTemprano = await s.llamar({
    accion: "reembolsar",
    ordenId: creadas[1].id,
    idempotencyKey: "reembolso-cancel-01",
  });
  assert.equal(reembolsoTemprano.status, 409);

  const reembolso = await s.llamar({
    accion: "reembolsar",
    ordenId: creadas[0].id,
    idempotencyKey: "reembolso-exito-001",
  });
  assert.equal(reembolso.status, 200);
  const cuerpoReembolso = await jsonDe(reembolso);
  assert.equal(cuerpoReembolso.operacion.estado, "reembolsada");
  assert.equal(cuerpoReembolso.rubros.valoraciones.saldo, 2000);

  const reembolso2 = await s.llamar({
    accion: "reembolsar",
    ordenId: creadas[0].id,
    idempotencyKey: "reembolso-exito-001",
  });
  assert.equal((await jsonDe(reembolso2)).duplicada, true);
  const final = await jsonDe(await s.llamar(null, { method: "GET" }));
  assert.equal(final.rubros.valoraciones.saldo, 2000);
  invariante({
    ...final,
    operaciones: final.operaciones.map((op) =>
      op.estado === "reembolsada" ? { ...op, estado: "reembolsada", folio: op.folio } : op,
    ),
  });
  const confirmadasDM = final.operaciones.filter(
    (op) => op.rubro === "donde_mas_se_necesite" && op.estado === "confirmada",
  );
  assert.equal(final.rubros.donde_mas_se_necesite.saldo, 1500 + confirmadasDM.reduce((s, op) => s + op.monto, 0));
});

test("rubro cubierto pausa captación sin reasignar y reiniciar_demo restaura saldos", async () => {
  const s = sesion();
  await s.llamar(null, { method: "GET" });
  const cubierto = await s.llamar({ accion: "alternar_rubro_cubierto", rubro: "valoraciones" });
  assert.equal((await jsonDe(cubierto)).rubros.valoraciones.cubierto, true);
  const intento = await s.llamar({
    accion: "crear_orden",
    rubro: "valoraciones",
    montoMxn: 20,
    idempotencyKey: "crear-cubierto-0001",
  });
  assert.equal(intento.status, 409);
  assert.equal((await jsonDe(intento)).codigo, "rubro_cubierto");
  const otro = await s.llamar({
    accion: "crear_orden",
    rubro: "tratamientos",
    montoMxn: 20,
    idempotencyKey: "crear-otro-rubro-01",
  });
  assert.equal(otro.status, 200);
  const estado = await jsonDe(otro);
  assert.equal(estado.rubros.valoraciones.saldo, 2000);
  assert.equal(estado.rubros.tratamientos.saldo, 3500);

  const llenar = await s.llamar({
    accion: "crear_orden",
    rubro: "donde_mas_se_necesite",
    montoMxn: 8500,
    idempotencyKey: "crear-llenar-meta-01",
  });
  const op = (await jsonDe(llenar)).operacion;
  const confirmada = await jsonDe(
    await s.llamar({
      accion: "resolver_orden",
      ordenId: op.id,
      idempotencyKey: "resolver-llenar-meta",
      resultado: "exito",
    }),
  );
  assert.equal(confirmada.rubros.donde_mas_se_necesite.cubierto, true);
  const pausa = await s.llamar({
    accion: "crear_orden",
    rubro: "donde_mas_se_necesite",
    montoMxn: 10,
    idempotencyKey: "crear-tras-meta-0001",
  });
  assert.equal(pausa.status, 409);

  const reinicio = await jsonDe(await s.llamar({ accion: "reiniciar_demo" }));
  assert.equal(reinicio.rubros.valoraciones.saldo, 2000);
  assert.equal(reinicio.rubros.valoraciones.cubierto, false);
  assert.equal(reinicio.operaciones.length, 0);
});

test("Cartas del patio: 5 pasos, omitir/retirar, bloqueos y apoyo intacto", async () => {
  const s = sesion();
  await s.llamar(null, { method: "GET" });
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 80,
      idempotencyKey: "crear-cartas-orden1",
    }),
  );
  const confirmada = await jsonDe(
    await s.llamar({
      accion: "resolver_orden",
      ordenId: creada.operacion.id,
      idempotencyKey: "resolver-cartas-001",
      resultado: "exito",
    }),
  );
  const saldo = confirmada.rubros.valoraciones.saldo;
  const folio = confirmada.operacion.folio;

  const omitir = await jsonDe(
    await s.llamar({ accion: "cartas_donante", permiso: "omitir", ordenId: creada.operacion.id }),
  );
  assert.equal(omitir.cartas.permisoDonante, "omitir");
  assert.equal(omitir.operacion.folio, folio);
  assert.equal(omitir.rubros.valoraciones.saldo, saldo);

  const aceptar = await jsonDe(
    await s.llamar({ accion: "cartas_donante", permiso: "aceptar", ordenId: creada.operacion.id }),
  );
  assert.equal(aceptar.cartas.permisoDonante, "aceptar");

  const rechazo = await jsonDe(await s.llamar({ accion: "cartas_paso", paso: 1, escenario: "rechazar" }));
  assert.equal(rechazo.cartas.apoyoIntacto, true);
  assert.equal(rechazo.cartas.soloAgradecimiento, true);
  assert.equal(rechazo.cartas.mensajeEnviado, false);

  await s.llamar({ accion: "cartas_paso", paso: 1, escenario: "aceptar_envio" });
  await s.llamar({ accion: "cartas_paso", paso: 1, escenario: "aceptar_respuesta" });

  const sinLicencia = await s.llamar({ accion: "cartas_paso", paso: 2, escenario: "obra_sin_licencia" });
  assert.equal(sinLicencia.status, 409);
  assert.equal((await jsonDe(sinLicencia)).codigo, "obra_sin_licencia");
  const avanceBloqueado = await s.llamar({ accion: "cartas_paso", paso: 3, escenario: "revision_ok" });
  assert.equal(avanceBloqueado.status, 409);

  await s.llamar({ accion: "cartas_paso", paso: 2, escenario: "autorizar_con_licencia" });
  const sinCarta = await s.llamar({ accion: "cartas_paso", paso: 3, escenario: "sin_carta" });
  assert.equal(sinCarta.status, 409);
  assert.equal((await jsonDe(sinCarta)).codigo, "sin_carta");

  await s.llamar({ accion: "cartas_paso", paso: 3, escenario: "revision_ok" });
  const vencido = await s.llamar({ accion: "cartas_paso", paso: 4, escenario: "enlace_vencido" });
  assert.equal(vencido.status, 409);
  assert.equal((await jsonDe(vencido)).codigo, "enlace_vencido");

  await s.llamar({ accion: "cartas_donante", permiso: "retirar", ordenId: creada.operacion.id });
  const revocado = await s.llamar({ accion: "cartas_paso", paso: 4, escenario: "entregar" });
  assert.equal(revocado.status, 409);
  assert.equal((await jsonDe(revocado)).codigo, "permiso_revocado");
  const trasRetiro = await jsonDe(await s.llamar(null, { method: "GET" }));
  assert.equal(trasRetiro.operacion ?? trasRetiro.operaciones[0].folio, folio);
  assert.equal(trasRetiro.rubros.valoraciones.saldo, saldo);
  assert.equal(trasRetiro.cartas.apoyoIntacto, true);

  await s.llamar({ accion: "cartas_donante", permiso: "aceptar", ordenId: creada.operacion.id });
  const entrega = await jsonDe(await s.llamar({ accion: "cartas_paso", paso: 4, escenario: "entregar" }));
  assert.equal(entrega.cartas.entregada, true);

  const bloqueada = await s.llamar({ accion: "cartas_paso", paso: 5, escenario: "respuesta_bloqueada" });
  assert.equal(bloqueada.status, 409);
  assert.equal((await jsonDe(bloqueada)).codigo, "respuesta_bloqueada");

  const respuesta = await jsonDe(await s.llamar({ accion: "cartas_paso", paso: 5, escenario: "respuesta_ok" }));
  assert.equal(respuesta.cartas.respuestaHecha, true);
  assert.equal(respuesta.cartas.paso, 5);
});

test("cero PII en payload hacia PayPal y en logs", async () => {
  const payload = payloadCrearOrden({
    rubro: "valoraciones",
    montoMxn: 123.45,
    referenciaOpaca: "MCC-FOND-VA-A1B2C3D4",
    idempotencyKey: "crear-pii-check-01",
  });
  const serial = JSON.stringify(payload);
  assert.equal(serial.includes("paciente"), false);
  assert.equal(serial.includes("diagnost"), false);
  assert.equal(serial.includes("expediente"), false);
  assert.equal(serial.includes("carta"), false);
  assert.deepEqual(Object.keys(payload).sort(), ["intent", "purchase_units"]);
  assert.deepEqual(Object.keys(payload.purchase_units[0]).sort(), ["amount", "custom_id", "invoice_id"]);
  assert.equal(payload.purchase_units[0].custom_id, "MCC-FOND-VA-A1B2C3D4");
  assert.equal(payload.purchase_units[0].amount.currency_code, "MXN");

  const s = sesion();
  await s.llamar({
    accion: "crear_orden",
    rubro: "valoraciones",
    montoMxn: 123.45,
    idempotencyKey: "crear-log-monto-001",
  });
  assert.ok(s.logs.length >= 1);
  for (const linea of s.logs) {
    const registro = JSON.parse(linea);
    assert.deepEqual(Object.keys(registro).sort(), ["accion", "codigo", "estado", "evento", "ms", "rubro"]);
    assert.equal(linea.includes("123.45"), false);
    assert.equal(linea.includes("mcc_donaciones_demo"), false);
    assert.equal(linea.includes("secreto-demo"), false);
    assert.equal(linea.includes("cookie"), false);
  }
});

test("métodos no permitidos responden 405 con Allow y las funciones no importan .ts", async () => {
  const put = await PUT();
  assert.equal(put.status, 405);
  assert.equal(put.headers.get("allow"), "GET, POST");
  const getHook = await GET_WEBHOOK();
  assert.equal(getHook.status, 405);
  assert.equal(getHook.headers.get("allow"), "POST");
  const getApi = await GET(pedido(null, { method: "GET" }));
  assert.equal([200, 503].includes(getApi.status), true);
  const postApi = await POST(pedido({ accion: "reiniciar_demo" }));
  assert.equal([200, 400, 503].includes(postApi.status), true);
  const postHook = await POST_WEBHOOK(
    pedidoWebhook({ event_id: "WH-API", event_type: "X", resource: {} }, { env: entorno() }),
  );
  assert.equal([200, 400, 401, 503].includes(postHook.status), true);

  const archivos = ["api/donaciones.ts", "api/donaciones-webhook.ts"];
  for (const nombre of await readdir(new URL("../server/donaciones/", import.meta.url))) {
    archivos.push(`server/donaciones/${nombre}`);
  }
  for (const archivo of archivos) {
    const fuente = await readFile(new URL(`../${archivo}`, import.meta.url), "utf8");
    assert.equal(fuente.includes('.ts"') || fuente.includes(".ts'"), false, archivo);
  }
});

test(".env.example separa simulación, Sandbox y Producción sin secretos", async () => {
  const ejemplo = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  for (const linea of [
    "PAYPAL_MODE=",
    "DONACIONES_SIM_SECRET=",
    "PAYPAL_SANDBOX_CLIENT_ID=",
    "PAYPAL_SANDBOX_CLIENT_SECRET=",
    "PAYPAL_SANDBOX_WEBHOOK_ID=",
    "PAYPAL_SANDBOX_MERCHANT_ID=",
    "PAYPAL_SANDBOX_HOSTED_BUTTON_ID=",
    "DONACIONES_DATABASE_URL=",
    "# PAYPAL_LIVE_CLIENT_ID=",
    "# PAYPAL_LIVE_CLIENT_SECRET=",
    "# PAYPAL_LIVE_WEBHOOK_ID=",
    "# PAYPAL_LIVE_MERCHANT_ID=",
  ]) {
    assert.equal(ejemplo.split("\n").includes(linea), true, linea);
  }
});

test("esqueleto sandbox no usa modo live y el secreto vacío se deriva fuera de producción", () => {
  const sandbox = crearAdaptador({ PAYPAL_MODE: "sandbox" });
  assert.equal(sandbox.modo, "sandbox");
  assert.equal(sandbox.listo, false);
  assert.equal(sandbox.host, "https://api-m.sandbox.paypal.com");
  assert.throws(() => crearAdaptador({ PAYPAL_MODE: "live" }));
  const derivado = secretoEstado({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_SHA: "abc123" });
  assert.equal(derivado.length > 10, true);
  assert.equal(secretoEstado({ VERCEL_ENV: "production" }), "");
  const local = secretoEstado({ VERCEL_ENV: "preview" });
  assert.equal(local.length > 10, true);
  const token = firmarEstado(
    {
      v: 1,
      exp: Math.floor(Date.now() / 1000) + 60,
      rubros: RUBROS_INICIALES,
      ops: [],
      ik: {},
      wh: [],
      cartas: {
        paso: 0,
        apoyoIntacto: true,
        permisoEnvio: null,
        permisoRespuesta: null,
        licencia: false,
        cartaLista: false,
        entregada: false,
        enlaceVencido: false,
        respuestaHecha: false,
        bloqueo: "",
        permisoDonante: "",
        soloAgradecimiento: true,
        intercambioCerrado: false,
        reporte: false,
      },
    },
    local,
  );
  assert.ok(tamanoToken(token) < COOKIE_MAX_BYTES);
});

test("monto inválido responde 400", async () => {
  const s = sesion();
  for (const montoMxn of [0, -1, 1.234, "10", 1e16]) {
    const respuesta = await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn,
      idempotencyKey: "crear-monto-malo-01",
    });
    assert.equal(respuesta.status, 400);
  }
});

test("la primera respuesta de navegador no expone el token en X-Donaciones-Estado", async () => {
  const respuesta = await manejarDonaciones(pedido(null, { method: "GET" }), { env: entorno(), registrar() {} });
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get("x-donaciones-estado"), null);
  assert.match(respuesta.headers.get("set-cookie") ?? "", /HttpOnly/);
});

test("un webhook discrepante no degrada una operación ya confirmada", async () => {
  const s = sesion();
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "valoraciones",
      montoMxn: 40,
      idempotencyKey: "crear-terminal-001",
    }),
  );
  await s.llamar({
    accion: "resolver_orden",
    ordenId: creada.operacion.id,
    idempotencyKey: "resolver-terminal-01",
    resultado: "exito",
  });
  const mala = await s.webhook({
    event_id: "WH-TERM-1",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: { ordenId: creada.operacion.id, monto: 41, moneda: "MXN", receptorId: "SIM-RECEPTOR-MCC" },
  });
  assert.equal(mala.status, 200);
  const cuerpo = await jsonDe(mala);
  assert.equal(cuerpo.operacion.estado, "confirmada");
  assert.equal(cuerpo.operacion.contabilizada, true);
  assert.equal(cuerpo.rubros.valoraciones.saldo, 2040);
});

test("cerrar y reportar funcionan aunque no se admita respuesta", async () => {
  const s = sesion();
  const creada = await jsonDe(
    await s.llamar({
      accion: "crear_orden",
      rubro: "tratamientos",
      montoMxn: 25,
      idempotencyKey: "crear-cartas-cerrar1",
    }),
  );
  await s.llamar({
    accion: "resolver_orden",
    ordenId: creada.operacion.id,
    idempotencyKey: "resolver-cartas-cer1",
    resultado: "exito",
  });
  await s.llamar({ accion: "cartas_donante", permiso: "aceptar", ordenId: creada.operacion.id });
  await s.llamar({ accion: "cartas_paso", paso: 1, escenario: "aceptar_envio" });
  await s.llamar({ accion: "cartas_paso", paso: 1, escenario: "rechazar_respuesta" });
  await s.llamar({ accion: "cartas_paso", paso: 2, escenario: "autorizar_con_licencia" });
  await s.llamar({ accion: "cartas_paso", paso: 3, escenario: "revision_ok" });
  const entrega = await jsonDe(await s.llamar({ accion: "cartas_paso", paso: 4, escenario: "entregar" }));
  assert.equal(entrega.cartas.entregada, true);
  const cierre = await s.llamar({ accion: "cartas_paso", paso: 5, escenario: "cerrar" });
  assert.equal(cierre.status, 200);
  assert.equal((await jsonDe(cierre)).cartas.intercambioCerrado, true);
  const reporte = await s.llamar({ accion: "cartas_paso", paso: 5, escenario: "reportar" });
  assert.equal(reporte.status, 200);
  assert.equal((await jsonDe(reporte)).cartas.reporte, true);
});

test("event_id fuera de formato responde 400", async () => {
  const s = sesion();
  await s.llamar(null, { method: "GET" });
  const mala = await s.webhook({
    event_id: "x",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: { ordenId: "SIM-ORD-00000000", monto: 10, moneda: "MXN", receptorId: "SIM-RECEPTOR-MCC" },
  });
  assert.equal(mala.status, 400);
});
