import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

const VERSION = 1;
const INFO = Buffer.from("mcc-boletin-tokens");
const SAL = Buffer.from("mentalcareclinic-boletin");
const BAJA_VIGENCIA_MS = 365 * 24 * 60 * 60 * 1000;

function horasDeConfirmacion(env = process.env) {
  const crudo = String(env.BOLETIN_CONFIRMAR_HORAS ?? "48").trim();
  const horas = Number(crudo);
  if (!Number.isFinite(horas) || horas <= 0) return 48;
  return horas;
}

function clavesDe(secreto) {
  const material = Buffer.from(hkdfSync("sha256", secreto, SAL, INFO, 64));
  return { cifrado: material.subarray(0, 32), firma: material.subarray(32, 64) };
}

function b64url(buf) {
  return Buffer.from(buf).toString("base64url");
}

function deB64url(texto) {
  if (typeof texto !== "string" || !texto || /[^A-Za-z0-9_-]/.test(texto)) return null;
  try {
    return Buffer.from(texto, "base64url");
  } catch {
    return null;
  }
}

function firmar(clave, texto) {
  return createHmac("sha256", clave).update(texto).digest();
}

function firmasIguales(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function emitirToken({ secreto, proposito, correo, ahora = Date.now(), env = process.env }) {
  if (!secreto) throw new Error("falta secreto");
  if (proposito !== "confirmar" && proposito !== "baja") throw new Error("proposito invalido");
  const { cifrado, firma } = clavesDe(secreto);
  const emitido = Math.floor(ahora / 1000);
  const vence =
    proposito === "confirmar"
      ? emitido + Math.round(horasDeConfirmacion(env) * 3600)
      : emitido + Math.round(BAJA_VIGENCIA_MS / 1000);
  const carga = JSON.stringify({
    v: VERSION,
    p: proposito,
    c: correo,
    iat: emitido,
    exp: vence,
  });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cifrado, iv);
  const cuerpo = Buffer.concat([cipher.update(carga, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const paquete = b64url(Buffer.concat([iv, tag, cuerpo]));
  const mac = b64url(firmar(firma, paquete));
  return `${paquete}.${mac}`;
}

export function leerToken(token, { secreto, proposito, ahora = Date.now() }) {
  if (!secreto || typeof token !== "string") return { ok: false, motivo: "invalido" };
  const partes = token.split(".");
  if (partes.length !== 2) return { ok: false, motivo: "invalido" };
  const [paquete, macTexto] = partes;
  const mac = deB64url(macTexto);
  const bruto = deB64url(paquete);
  if (!mac || !bruto || bruto.length < 12 + 16 + 1) return { ok: false, motivo: "invalido" };

  const { cifrado, firma } = clavesDe(secreto);
  const esperada = firmar(firma, paquete);
  if (!firmasIguales(mac, esperada)) return { ok: false, motivo: "invalido" };

  const iv = bruto.subarray(0, 12);
  const tag = bruto.subarray(12, 28);
  const cuerpo = bruto.subarray(28);
  let claro;
  try {
    const decipher = createDecipheriv("aes-256-gcm", cifrado, iv);
    decipher.setAuthTag(tag);
    claro = Buffer.concat([decipher.update(cuerpo), decipher.final()]).toString("utf8");
  } catch {
    return { ok: false, motivo: "invalido" };
  }

  let datos;
  try {
    datos = JSON.parse(claro);
  } catch {
    return { ok: false, motivo: "invalido" };
  }
  if (!datos || datos.v !== VERSION) return { ok: false, motivo: "invalido" };
  if (datos.p !== "confirmar" && datos.p !== "baja") return { ok: false, motivo: "invalido" };
  if (typeof datos.c !== "string" || !datos.c) return { ok: false, motivo: "invalido" };
  if (proposito && datos.p !== proposito) return { ok: false, motivo: "invalido" };

  const ahoraSeg = Math.floor(ahora / 1000);
  if (typeof datos.exp !== "number" || ahoraSeg > datos.exp) {
    return { ok: false, motivo: "vencido" };
  }

  return { ok: true, datos: { proposito: datos.p, correo: datos.c, emitido: datos.iat, vence: datos.exp } };
}
