import { createHmac, timingSafeEqual } from "node:crypto";
import {
  COOKIE_MAX_BYTES,
  COOKIE_NOMBRE,
  COOKIE_PATH,
  ESTADOS_OP,
  MAX_IK,
  MAX_OPS,
  MAX_WH,
  RUBROS,
  TTL_SEGUNDOS,
  comisionDemo,
  netoDemo,
  rubrosIniciales,
} from "./contrato.mjs";
import { cartasIniciales } from "./cartas.mjs";

function b64url(valor) {
  return Buffer.from(valor).toString("base64url");
}

function deB64url(valor) {
  return Buffer.from(valor, "base64url");
}

export function secretoEstado(env = process.env) {
  const explicito = String(env.DONACIONES_SIM_SECRET ?? "").trim();
  if (explicito) return explicito;
  if (env.VERCEL_ENV === "production") return "";
  const semilla = env.VERCEL_GIT_COMMIT_SHA ?? "local-sim";
  return createHmac("sha256", "mcc-donaciones-sim").update(String(semilla)).digest("hex");
}

export function estadoInicial(ahoraMs = Date.now()) {
  return {
    v: 1,
    exp: Math.floor(ahoraMs / 1000) + TTL_SEGUNDOS,
    rubros: rubrosIniciales(),
    ops: [],
    ik: {},
    wh: [],
    cartas: cartasIniciales(),
  };
}

function recortarVentanas(estado) {
  if (estado.ops.length > MAX_OPS) estado.ops = estado.ops.slice(-MAX_OPS);
  const claves = Object.keys(estado.ik);
  if (claves.length > MAX_IK) {
    for (const clave of claves.slice(0, claves.length - MAX_IK)) delete estado.ik[clave];
  }
  if (estado.wh.length > MAX_WH) estado.wh = estado.wh.slice(-MAX_WH);
  return estado;
}

function aCable(estado) {
  const compacto = recortarVentanas(estado);
  return {
    v: 1,
    e: compacto.exp,
    r: RUBROS.map((id) => {
      const rubro = compacto.rubros[id];
      return [Math.round(rubro.saldo * 100), Math.round(rubro.meta * 100), rubro.cubierto ? 1 : 0];
    }),
    o: compacto.ops.map((op) => [
      String(op.id).slice(-8),
      op.folio ? String(op.folio).replace(/^DEMO-/, "").replace("-", "") : "",
      String(op.ref).replace(/^MCC-FOND-/, "").replace("-", ""),
      RUBROS.indexOf(op.rubro),
      Math.round(op.monto * 100),
      Math.max(0, ESTADOS_OP.indexOf(op.estado)),
      op.contabilizada ? 1 : 0,
      Math.floor(Date.parse(op.creadaEn) / 1000) || 0,
    ]),
    i: Object.entries(compacto.ik).map(([clave, valor]) => [clave, String(valor).slice(-8)]),
    w: compacto.wh,
    c: [
      compacto.cartas.paso,
      compacto.cartas.apoyoIntacto ? 1 : 0,
      compacto.cartas.permisoEnvio === null ? -1 : compacto.cartas.permisoEnvio ? 1 : 0,
      compacto.cartas.permisoRespuesta === null ? -1 : compacto.cartas.permisoRespuesta ? 1 : 0,
      compacto.cartas.licencia ? 1 : 0,
      compacto.cartas.cartaLista ? 1 : 0,
      compacto.cartas.entregada ? 1 : 0,
      compacto.cartas.enlaceVencido ? 1 : 0,
      compacto.cartas.respuestaHecha ? 1 : 0,
      compacto.cartas.bloqueo || "",
      compacto.cartas.permisoDonante || "",
      compacto.cartas.soloAgradecimiento ? 1 : 0,
      compacto.cartas.intercambioCerrado ? 1 : 0,
      compacto.cartas.reporte ? 1 : 0,
    ],
  };
}

function deCable(cable) {
  if (!cable || cable.v !== 1 || !Array.isArray(cable.r) || !Array.isArray(cable.o)) return null;
  const rubros = {};
  for (let i = 0; i < RUBROS.length; i += 1) {
    const fila = cable.r[i] ?? [];
    rubros[RUBROS[i]] = {
      saldo: (fila[0] ?? 0) / 100,
      meta: (fila[1] ?? 0) / 100,
      cubierto: fila[2] === 1,
    };
  }
  const ops = cable.o.map((fila) => {
    const monto = (fila[4] ?? 0) / 100;
    const folioCrudo = String(fila[1] ?? "");
    const refCrudo = String(fila[2] ?? "");
    return {
      id: `SIM-ORD-${fila[0]}`,
      folio: folioCrudo ? `DEMO-${folioCrudo.slice(0, 8)}-${folioCrudo.slice(8)}` : null,
      ref: `MCC-FOND-${refCrudo.slice(0, 2)}-${refCrudo.slice(2)}`,
      rubro: RUBROS[fila[3]] ?? "valoraciones",
      monto,
      comision: comisionDemo(monto),
      neto: netoDemo(monto),
      estado: ESTADOS_OP[fila[5]] ?? "creada",
      contabilizada: fila[6] === 1,
      creadaEn: new Date((fila[7] ?? 0) * 1000).toISOString(),
    };
  });
  const ik = {};
  for (const par of cable.i ?? []) ik[par[0]] = `SIM-ORD-${par[1]}`;
  const c = cable.c ?? [];
  const cartas = cartasIniciales();
  cartas.paso = c[0] ?? 0;
  cartas.apoyoIntacto = c[1] !== 0;
  cartas.permisoEnvio = c[2] === -1 ? null : c[2] === 1;
  cartas.permisoRespuesta = c[3] === -1 ? null : c[3] === 1;
  cartas.licencia = c[4] === 1;
  cartas.cartaLista = c[5] === 1;
  cartas.entregada = c[6] === 1;
  cartas.enlaceVencido = c[7] === 1;
  cartas.respuestaHecha = c[8] === 1;
  cartas.bloqueo = c[9] ?? "";
  cartas.permisoDonante = c[10] ?? "";
  cartas.soloAgradecimiento = c[11] !== 0;
  cartas.intercambioCerrado = c[12] === 1;
  cartas.reporte = c[13] === 1;
  return {
    v: 1,
    exp: cable.e,
    rubros,
    ops,
    ik,
    wh: Array.isArray(cable.w) ? cable.w : [],
    cartas,
  };
}

export function firmarEstado(estado, secreto) {
  recortarVentanas(estado);
  let payload = b64url(JSON.stringify(aCable(estado)));
  let token = `${payload}.${createHmac("sha256", secreto).update(payload).digest("base64url")}`;
  while (token.length >= COOKIE_MAX_BYTES && estado.ops.length > 1) {
    estado.ops.shift();
    payload = b64url(JSON.stringify(aCable(estado)));
    token = `${payload}.${createHmac("sha256", secreto).update(payload).digest("base64url")}`;
  }
  while (token.length >= COOKIE_MAX_BYTES && estado.wh.length > 0) {
    estado.wh.shift();
    payload = b64url(JSON.stringify(aCable(estado)));
    token = `${payload}.${createHmac("sha256", secreto).update(payload).digest("base64url")}`;
  }
  while (token.length >= COOKIE_MAX_BYTES && Object.keys(estado.ik).length > 0) {
    delete estado.ik[Object.keys(estado.ik)[0]];
    payload = b64url(JSON.stringify(aCable(estado)));
    token = `${payload}.${createHmac("sha256", secreto).update(payload).digest("base64url")}`;
  }
  return token;
}

export function verificarEstado(token, secreto, ahoraMs = Date.now()) {
  if (!token || typeof token !== "string" || !secreto) return { ok: false, motivo: "vacio" };
  const corte = token.lastIndexOf(".");
  if (corte <= 0) return { ok: false, motivo: "formato" };
  const payload = token.slice(0, corte);
  const firma = token.slice(corte + 1);
  const esperada = createHmac("sha256", secreto).update(payload).digest("base64url");
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, motivo: "firma" };
  let cable;
  try {
    cable = JSON.parse(deB64url(payload).toString("utf8"));
  } catch {
    return { ok: false, motivo: "json" };
  }
  const estado = deCable(cable);
  if (!estado || typeof estado.exp !== "number") return { ok: false, motivo: "estructura" };
  if (estado.exp * 1000 <= ahoraMs) return { ok: true, expirado: true, estado: estadoInicial(ahoraMs) };
  return { ok: true, expirado: false, estado };
}

export function cookieDe(request) {
  const crudo = request.headers.get("cookie") ?? "";
  for (const parte of crudo.split(";")) {
    const [nombre, ...resto] = parte.trim().split("=");
    if (nombre === COOKIE_NOMBRE) return resto.join("=");
  }
  return "";
}

export function encabezadoEstado(request) {
  return (request.headers.get("x-donaciones-estado") ?? "").trim();
}

export function leerEstadoDeSolicitud(request, env, ahoraMs = Date.now()) {
  const secreto = secretoEstado(env);
  if (!secreto) return { ok: false, motivo: "secreto" };
  const token = encabezadoEstado(request) || cookieDe(request);
  if (!token) return { ok: true, estado: estadoInicial(ahoraMs), secreto, nuevo: true };
  const verificado = verificarEstado(token, secreto, ahoraMs);
  if (!verificado.ok) return verificado;
  return { ok: true, estado: verificado.estado, secreto, nuevo: false, expirado: verificado.expirado };
}

export function cookieSerializada(token, request) {
  const https = !request || new URL(request.url).protocol === "https:";
  const secure = https ? "; Secure" : "";
  return `${COOKIE_NOMBRE}=${token}; HttpOnly${secure}; SameSite=Lax; Path=${COOKIE_PATH}; Max-Age=${TTL_SEGUNDOS}`;
}

export function encabezadosEstado(token, request, env = process.env) {
  const headers = { "Set-Cookie": cookieSerializada(token, request) };
  const local = env.CHAT_DEV_LOCAL === "1" && env.VERCEL !== "1";
  const pidioCabecera = Boolean(request?.headers.get("x-donaciones-estado"));
  if (local || pidioCabecera) headers["X-Donaciones-Estado"] = token;
  return headers;
}

export function tamanoToken(token) {
  return Buffer.byteLength(String(token), "utf8");
}

export function recordarIk(estado, clave, valor) {
  estado.ik[clave] = valor;
  const claves = Object.keys(estado.ik);
  if (claves.length > MAX_IK) delete estado.ik[claves[0]];
}

export function recordarWebhook(estado, eventId) {
  if (!estado.wh.includes(eventId)) estado.wh.push(eventId);
  if (estado.wh.length > MAX_WH) estado.wh = estado.wh.slice(-MAX_WH);
}

export function agregarOp(estado, op) {
  estado.ops.push(op);
  if (estado.ops.length > MAX_OPS) estado.ops = estado.ops.slice(-MAX_OPS);
}

export function buscarOp(estado, ordenId) {
  return estado.ops.find((op) => op.id === ordenId) ?? null;
}
