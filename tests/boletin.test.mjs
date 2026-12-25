import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { GET, HEAD, OPTIONS, PATCH, POST, PUT, DELETE } from "../api/boletin.ts";
import { TEXTOS } from "../server/boletin/contrato.mjs";
import { manejarBoletin, secretoBoletin } from "../server/boletin/manejar.mjs";
import { ResendBoletinAdapter } from "../server/boletin/resend-adapter.mjs";
import { emitirToken, leerToken } from "../server/boletin/tokens.mjs";
import { generarCorreo, marcadoresPendientes } from "../scripts/boletin/generar-correo.mjs";

const ORIGEN = "https://app.mentalcareclinic.com";
const CORREO = "info@mentalcareclinic.com";
const SECRETO = "secreto-de-prueba-boletin";
const ARROBA = String.fromCharCode(64);

function pedido(cuerpo, extra = {}) {
  const headers = {
    host: "app.mentalcareclinic.com",
    origin: ORIGEN,
    "content-type": "application/json",
    "sec-fetch-site": "same-origin",
    ...extra.headers,
  };
  return new Request("https://app.mentalcareclinic.com/api/boletin", {
    method: extra.method ?? "POST",
    headers,
    body: extra.body ?? JSON.stringify(cuerpo),
  });
}

function entorno(extra = {}) {
  return {
    BOLETIN_MODE: "",
    BOLETIN_TOKEN_SECRET: SECRETO,
    BOLETIN_CONFIRMAR_HORAS: "48",
    ...extra,
  };
}

function opciones(extra = {}) {
  return { env: entorno(extra.env), registrar() {}, ahora: extra.ahora };
}

function tokenDe(url) {
  return new URL(url, ORIGEN).searchParams.get("t");
}

test("suscribir responde 200 con mensaje neutro y confirmarUrl simulada", async () => {
  const respuesta = await manejarBoletin(
    pedido({ accion: "suscribir", correo: `  ${CORREO.toUpperCase()}  `, consentimiento: true }),
    opciones(),
  );
  assert.equal(respuesta.status, 200);
  const cuerpo = await respuesta.json();
  assert.equal(cuerpo.ok, true);
  assert.equal(cuerpo.mensaje, TEXTOS.suscribir);
  assert.match(cuerpo.simulacion.confirmarUrl, /^\/publicaciones\/confirmar\?t=/);
  assert.equal(cuerpo.simulacion.confirmarUrl.includes(CORREO), false);
});

test("doble opt-in: confirmar entrega bajaUrl y baja cierra la suscripción", async () => {
  const alta = await manejarBoletin(
    pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }),
    opciones(),
  );
  const confirmarUrl = (await alta.json()).simulacion.confirmarUrl;
  const confirmar = await manejarBoletin(
    pedido({ accion: "confirmar", token: tokenDe(confirmarUrl) }),
    opciones(),
  );
  assert.equal(confirmar.status, 200);
  const cuerpoConfirmar = await confirmar.json();
  assert.equal(cuerpoConfirmar.mensaje, TEXTOS.confirmar);
  assert.match(cuerpoConfirmar.simulacion.bajaUrl, /^\/publicaciones\/baja\?t=/);

  const baja = await manejarBoletin(
    pedido({ accion: "baja", token: tokenDe(cuerpoConfirmar.simulacion.bajaUrl) }),
    opciones(),
  );
  assert.equal(baja.status, 200);
  assert.equal((await baja.json()).mensaje, TEXTOS.baja);

  const repetida = await manejarBoletin(
    pedido({ accion: "confirmar", token: tokenDe(confirmarUrl) }),
    opciones(),
  );
  assert.equal(repetida.status, 200);
});

test("tokens inválidos, adulterados, vencidos y de propósito cruzado responden 400", async () => {
  const alta = await manejarBoletin(
    pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }),
    opciones(),
  );
  const tokenConfirmar = tokenDe((await alta.json()).simulacion.confirmarUrl);

  const malFormado = await manejarBoletin(pedido({ accion: "confirmar", token: "no-es-un-token" }), opciones());
  assert.equal(malFormado.status, 400);
  assert.equal((await malFormado.json()).codigo, "solicitud_invalida");

  const adulterado = `${tokenConfirmar.slice(0, -2)}aa`;
  const firma = await manejarBoletin(pedido({ accion: "confirmar", token: adulterado }), opciones());
  assert.equal(firma.status, 400);

  const cruzadoBaja = await manejarBoletin(pedido({ accion: "baja", token: tokenConfirmar }), opciones());
  assert.equal(cruzadoBaja.status, 400);

  const confirmar = await manejarBoletin(pedido({ accion: "confirmar", token: tokenConfirmar }), opciones());
  const tokenBaja = tokenDe((await confirmar.json()).simulacion.bajaUrl);
  const cruzadoConfirmar = await manejarBoletin(
    pedido({ accion: "confirmar", token: tokenBaja }),
    opciones(),
  );
  assert.equal(cruzadoConfirmar.status, 400);

  const emitido = Date.now() - 49 * 3600 * 1000;
  const vencido = emitirToken({
    secreto: SECRETO,
    proposito: "confirmar",
    correo: CORREO,
    ahora: emitido,
    env: entorno(),
  });
  const tarde = await manejarBoletin(pedido({ accion: "confirmar", token: vencido }), opciones());
  assert.equal(tarde.status, 400);
  const cuerpoVencido = await tarde.json();
  assert.equal(cuerpoVencido.codigo, "enlace_vencido");
  assert.equal(cuerpoVencido.mensaje, TEXTOS.enlaceVencido);

  const bajaAntigua = emitirToken({
    secreto: SECRETO,
    proposito: "baja",
    correo: CORREO,
    ahora: emitido,
    env: entorno(),
  });
  const bajaSigue = await manejarBoletin(pedido({ accion: "baja", token: bajaAntigua }), opciones());
  assert.equal(bajaSigue.status, 200);
});

test("el candado responde 503 en resend, live y production", async () => {
  const cuerpo = { accion: "suscribir", correo: CORREO, consentimiento: true };
  for (const env of [
    entorno({ BOLETIN_MODE: "resend" }),
    entorno({ BOLETIN_MODE: "live" }),
    entorno({ VERCEL_ENV: "production" }),
    entorno({ VERCEL_ENV: "production", BOLETIN_TOKEN_SECRET: "" }),
    entorno({ BOLETIN_MODE: "resend", BOLETIN_TOKEN_SECRET: "" }),
    entorno({ BOLETIN_MODE: "live", BOLETIN_TOKEN_SECRET: "" }),
  ]) {
    const respuesta = await manejarBoletin(pedido(cuerpo), { env, registrar() {} });
    assert.equal(respuesta.status, 503);
    assert.equal((await respuesta.json()).codigo, "no_disponible");
  }
  const simulado = await manejarBoletin(pedido(cuerpo), opciones({ env: { BOLETIN_MODE: "simulado" } }));
  assert.equal(simulado.status, 200);
});

test("sin BOLETIN_TOKEN_SECRET fuera de producción deriva el secreto de demostración", async () => {
  const sha = "abc123def456";
  const derivadoSha = createHmac("sha256", "mcc-boletin-sim").update(sha).digest("hex");
  const derivadoLocal = createHmac("sha256", "mcc-boletin-sim").update("local-boletin-sim").digest("hex");
  assert.equal(secretoBoletin({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_SHA: sha }), derivadoSha);
  assert.equal(secretoBoletin({ BOLETIN_MODE: "simulado" }), derivadoLocal);
  assert.equal(secretoBoletin({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: sha }), "");
  assert.equal(secretoBoletin({ BOLETIN_MODE: "resend", VERCEL_GIT_COMMIT_SHA: sha }), "");
  assert.equal(secretoBoletin(entorno()), SECRETO);

  const envPreview = entorno({
    BOLETIN_TOKEN_SECRET: "",
    BOLETIN_MODE: "simulado",
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_SHA: sha,
    VERCEL_URL: "preview.vercel.app",
  });
  const origenPreview = { headers: { origin: "https://preview.vercel.app" } };

  const alta = await manejarBoletin(
    pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }, origenPreview),
    { env: envPreview, registrar() {} },
  );
  assert.equal(alta.status, 200);
  const confirmarUrl = (await alta.json()).simulacion.confirmarUrl;
  const tokenConfirmar = tokenDe(confirmarUrl);
  const leido = leerToken(tokenConfirmar, { secreto: derivadoSha, proposito: "confirmar" });
  assert.equal(leido.ok, true);
  assert.equal(leido.datos.correo, CORREO);

  const confirmar = await manejarBoletin(
    pedido({ accion: "confirmar", token: tokenConfirmar }, origenPreview),
    { env: envPreview, registrar() {} },
  );
  assert.equal(confirmar.status, 200);
  const cuerpoConfirmar = await confirmar.json();
  assert.equal(cuerpoConfirmar.mensaje, TEXTOS.confirmar);

  const baja = await manejarBoletin(
    pedido({ accion: "baja", token: tokenDe(cuerpoConfirmar.simulacion.bajaUrl) }, origenPreview),
    { env: envPreview, registrar() {} },
  );
  assert.equal(baja.status, 200);
  assert.equal((await baja.json()).mensaje, TEXTOS.baja);

  const envLocal = entorno({ BOLETIN_TOKEN_SECRET: "", BOLETIN_MODE: "" });
  const altaLocal = await manejarBoletin(
    pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }),
    { env: envLocal, registrar() {} },
  );
  assert.equal(altaLocal.status, 200);
  const tokenLocal = tokenDe((await altaLocal.json()).simulacion.confirmarUrl);
  assert.equal(leerToken(tokenLocal, { secreto: derivadoLocal, proposito: "confirmar" }).ok, true);

  const confirmarLocal = await manejarBoletin(
    pedido({ accion: "confirmar", token: tokenLocal }),
    { env: envLocal, registrar() {} },
  );
  assert.equal(confirmarLocal.status, 200);
  const bajaLocal = await manejarBoletin(
    pedido({ accion: "baja", token: tokenDe((await confirmarLocal.json()).simulacion.bajaUrl) }),
    { env: envLocal, registrar() {} },
  );
  assert.equal(bajaLocal.status, 200);

  const tokenAjeno = emitirToken({
    secreto: derivadoSha,
    proposito: "confirmar",
    correo: CORREO,
    env: envPreview,
  });
  const confirmarAjeno = await manejarBoletin(
    pedido({ accion: "confirmar", token: tokenAjeno }, origenPreview),
    { env: envPreview, registrar() {} },
  );
  assert.equal(confirmarAjeno.status, 200);
});

test("Origin, Referer y Sec-Fetch-Site ajenos responden 403", async () => {
  const cuerpo = { accion: "suscribir", correo: CORREO, consentimiento: true };
  const env = entorno({ VERCEL_URL: "preview.vercel.app" });

  const mismo = await manejarBoletin(pedido(cuerpo), { env, registrar() {} });
  assert.equal(mismo.status, 200);

  const preview = await manejarBoletin(
    pedido(cuerpo, { headers: { origin: "https://preview.vercel.app" } }),
    { env, registrar() {} },
  );
  assert.equal(preview.status, 200);

  const ajeno = await manejarBoletin(
    pedido(cuerpo, { headers: { origin: "https://otro.example" } }),
    { env, registrar() {} },
  );
  assert.equal(ajeno.status, 403);

  const referer = await manejarBoletin(
    pedido(cuerpo, { headers: { origin: "", referer: "https://app.mentalcareclinic.com/publicaciones" } }),
    { env, registrar() {} },
  );
  assert.equal(referer.status, 200);

  const sinNada = await manejarBoletin(pedido(cuerpo, { headers: { origin: "", referer: "" } }), {
    env,
    registrar() {},
  });
  assert.equal(sinNada.status, 403);

  const cruzado = await manejarBoletin(pedido(cuerpo, { headers: { "sec-fetch-site": "cross-site" } }), {
    env,
    registrar() {},
  });
  assert.equal(cruzado.status, 403);

  const envSinSecreto = entorno({
    BOLETIN_TOKEN_SECRET: "",
    VERCEL_ENV: "preview",
    VERCEL_URL: "preview.vercel.app",
    VERCEL_GIT_COMMIT_SHA: "abc123def456",
  });
  const previewSinOrigen = await manejarBoletin(
    pedido(cuerpo, { headers: { origin: "", referer: "" } }),
    { env: envSinSecreto, registrar() {} },
  );
  assert.equal(previewSinOrigen.status, 403);
  assert.equal((await previewSinOrigen.json()).codigo, "origen_no_permitido");
});

test("métodos distintos de POST responden 405 con Allow POST", async () => {
  for (const handler of [GET, PUT, PATCH, DELETE, HEAD, OPTIONS]) {
    const respuesta = await handler();
    assert.equal(respuesta.status, 405);
    assert.equal(respuesta.headers.get("allow"), "POST");
    assert.equal((await respuesta.json()).codigo, "metodo_no_permitido");
  }
  const getManejar = await manejarBoletin(
    new Request("https://app.mentalcareclinic.com/api/boletin", { method: "GET" }),
    opciones(),
  );
  assert.equal(getManejar.status, 405);
  assert.equal(getManejar.headers.get("allow"), "POST");
});

test("validación: 2 KB, Content-Type, consentimiento y correo", async () => {
  const enorme = "x".repeat(2 * 1024 + 1);
  const cuerpo = await manejarBoletin(pedido({}, { body: enorme }), opciones());
  assert.equal(cuerpo.status, 400);

  const tipo = await manejarBoletin(
    pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }, { headers: { "content-type": "text/plain" } }),
    opciones(),
  );
  assert.equal(tipo.status, 400);

  const sinCasilla = await manejarBoletin(
    pedido({ accion: "suscribir", correo: CORREO, consentimiento: false }),
    opciones(),
  );
  assert.equal(sinCasilla.status, 400);

  const invalidos = [
    "",
    "sin-arroba",
    `local${ARROBA}sindominio`,
    `a${ARROBA}b${ARROBA}c.example`,
    `con espacio${ARROBA}mentalcareclinic.com`,
    `linea\n${ARROBA}mentalcareclinic.com`,
    `${"a".repeat(250)}${ARROBA}x.co`,
  ];
  for (const correo of invalidos) {
    const respuesta = await manejarBoletin(
      pedido({ accion: "suscribir", correo, consentimiento: true }),
      opciones(),
    );
    assert.equal(respuesta.status, 400, correo);
  }

  const accion = await manejarBoletin(pedido({ accion: "otra", correo: CORREO, consentimiento: true }), opciones());
  assert.equal(accion.status, 400);

  const roto = await manejarBoletin(pedido({}, { body: "{no" }), opciones());
  assert.equal(roto.status, 400);
});

test("la bitácora solo lleva evento, accion, estado y ms, sin correo ni token", async () => {
  const lineas = [];
  const alta = await manejarBoletin(pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }), {
    env: entorno(),
    registrar(linea) {
      lineas.push(linea);
    },
  });
  const token = tokenDe((await alta.json()).simulacion.confirmarUrl);
  await manejarBoletin(pedido({ accion: "confirmar", token }), {
    env: entorno(),
    registrar(linea) {
      lineas.push(linea);
    },
  });
  assert.equal(lineas.length, 2);
  for (const linea of lineas) {
    const registro = JSON.parse(linea);
    assert.deepEqual(Object.keys(registro).sort(), ["accion", "estado", "evento", "ms"]);
    assert.equal(registro.evento, "boletin");
    assert.equal(linea.includes(CORREO), false);
    assert.equal(linea.includes(token), false);
    assert.equal(linea.includes("consentimiento"), false);
  }
});

test("ResendBoletinAdapter y manejar no llaman a fetch", async () => {
  const original = globalThis.fetch;
  let llamadas = 0;
  globalThis.fetch = async () => {
    llamadas += 1;
    throw new Error("fetch no debe usarse");
  };
  try {
    const adapter = new ResendBoletinAdapter({
      RESEND_API_KEY: "clave",
      RESEND_TEAM_ID: "team",
      RESEND_SEGMENT_ID: "seg",
      RESEND_TOPIC_ID: "top",
      RESEND_FROM: CORREO,
    });
    const fuente = await readFile(new URL("../server/boletin/resend-adapter.mjs", import.meta.url), "utf8");
    const manejarFuente = await readFile(new URL("../server/boletin/manejar.mjs", import.meta.url), "utf8");
    assert.equal(fuente.includes("fetch("), false);
    assert.equal(manejarFuente.includes("fetch("), false);
    assert.equal(adapter.configuracion().rastreoAperturas, false);
    assert.equal(adapter.configuracion().rastreoClics, false);
    for (const metodo of ["contactoPendiente", "correoConfirmacion", "confirmar", "baja", "broadcastBorrador"]) {
      const resultado = await adapter[metodo]();
      assert.equal(resultado.bloqueado, true);
    }
    const alta = await manejarBoletin(
      pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }),
      opciones(),
    );
    assert.equal(alta.status, 200);
    assert.equal(llamadas, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("las respuestas llevan Cache-Control no-store, nosniff y noindex", async () => {
  const respuesta = await manejarBoletin(
    pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }),
    opciones(),
  );
  assert.equal(respuesta.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(respuesta.headers.get("cache-control"), "no-store");
  assert.equal(respuesta.headers.get("x-content-type-options"), "nosniff");
  assert.equal(respuesta.headers.get("x-robots-tag"), "noindex");
  const post = await POST(pedido({ accion: "suscribir", correo: CORREO, consentimiento: true }));
  assert.equal(post.status, 200);
  assert.equal(post.headers.get("cache-control"), "no-store");
});

test("api/boletin y server/boletin no importan rutas terminadas en .ts", async () => {
  const archivos = ["api/boletin.ts"];
  for (const nombre of await readdir(new URL("../server/boletin/", import.meta.url))) {
    archivos.push(`server/boletin/${nombre}`);
  }
  for (const archivo of archivos) {
    const fuente = await readFile(new URL(`../${archivo}`, import.meta.url), "utf8");
    assert.equal(fuente.includes('.ts"') || fuente.includes(".ts'"), false, archivo);
  }
  const funciones = (await readdir(new URL("../api/", import.meta.url))).filter((nombre) => nombre.endsWith(".ts"));
  assert.deepEqual(funciones.sort(), ["boletin.ts", "chat.ts"]);
});

test("la plantilla mide 600 px y el generador no deja marcadores en la copia de revisión", async () => {
  const html = await readFile(new URL("../emails/boletin/correo-resend.html", import.meta.url), "utf8");
  const txt = await readFile(new URL("../emails/boletin/correo-resend.txt", import.meta.url), "utf8");
  assert.equal(html.includes("max-width:600px"), true);
  assert.equal(html.includes('width="600"'), true);
  assert.equal(html.includes("max-width:640px"), false);
  assert.equal(html.includes('width="640"'), false);
  assert.equal(html.includes('alt="MentalCareClinic"'), true);
  assert.equal(html.includes("width:240px"), true);
  assert.equal(html.includes("__LOGO_HTTPS__"), true);
  assert.equal(html.includes("__EDICION_HTTPS__"), true);
  assert.equal(html.includes("__AVISO_HTTPS__"), true);
  assert.equal(html.includes("{{{RESEND_UNSUBSCRIBE_URL}}}"), true);
  assert.equal(txt.includes("__EDICION_HTTPS__"), true);

  const tmp = await mkdtemp(path.join(tmpdir(), "mcc-boletin-"));
  const jsonPath = path.join(tmp, "edicion.json");
  await writeFile(
    jsonPath,
    JSON.stringify({
      esquema: "mcc-boletin-edicion/v1",
      correo: { asunto: "Salud mental 2026" },
    }),
  );

  const revision = await generarCorreo({
    modo: "revision",
    json: jsonPath,
    logo: "https://preview.example/boletin/logo-correo.png",
    edicion: "https://preview.example/publicaciones/2026-12",
    aviso: "https://preview.example/avisodeprivacidad",
    baja: "/publicaciones/baja?t=revision",
    salida: tmp,
  });
  assert.deepEqual(marcadoresPendientes(revision.html), []);
  assert.deepEqual(marcadoresPendientes(revision.txt), []);
  assert.equal(revision.html.includes("__"), false);
  assert.equal(revision.html.includes("{{{"), false);
  assert.equal(revision.html.includes("/publicaciones/baja?t=revision"), true);
  assert.equal(revision.html.includes("https://preview.example/publicaciones/2026-12#depre"), true);

  const broadcast = await generarCorreo({
    modo: "broadcast",
    json: jsonPath,
    logo: "https://www.example/boletin/logo-correo.png",
    edicion: "https://www.example/publicaciones/2026-12",
    aviso: "https://www.example/avisodeprivacidad",
    salida: tmp,
  });
  assert.deepEqual(marcadoresPendientes(broadcast.html, { conservarResend: true }), []);
  assert.equal(broadcast.html.includes("{{{RESEND_UNSUBSCRIBE_URL}}}"), true);
  assert.equal(broadcast.html.includes("__LOGO_HTTPS__"), false);
});

test(".env.example deja las variables del boletín vacías y sin remitente editorial", async () => {
  const ejemplo = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  for (const linea of [
    "BOLETIN_MODE=",
    "BOLETIN_TOKEN_SECRET=",
    "BOLETIN_CONFIRMAR_HORAS=48",
    "RESEND_API_KEY=",
    "RESEND_TEAM_ID=",
    "RESEND_SEGMENT_ID=",
    "RESEND_TOPIC_ID=",
    "RESEND_FROM=",
  ]) {
    assert.equal(ejemplo.split("\n").includes(linea), true, linea);
  }
  assert.equal(ejemplo.includes("editorial"), false);
});
