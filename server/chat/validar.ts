import type { ChatRequest, Mensaje, Rol } from "./contrato.ts";

export const MAX_CUERPO = 16 * 1024;
export const MAX_MENSAJE = 500;
export const MAX_ASISTENTE = 900;
export const MAX_TURNO = 12;
export const MAX_MENSAJES_HISTORIAL = 16;

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function puntosDeCodigo(texto: string) {
  return [...texto].length;
}

function textoValido(texto: unknown, maximo: number) {
  if (typeof texto !== "string") return false;
  if (CONTROL.test(texto)) return false;
  const limpio = texto.trim();
  const largo = puntosDeCodigo(limpio);
  return largo >= 1 && largo <= maximo;
}

export async function leerCuerpoLimitado(request: Request, tope = MAX_CUERPO) {
  if (!request.body) return { ok: true as const, texto: "" };
  const lector = request.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > tope) {
      try {
        await lector.cancel();
      } catch {
        /* El tope ya se alcanzó. */
      }
      return { ok: false as const, motivo: "cuerpo" };
    }
    trozos.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, offset);
    offset += trozo.byteLength;
  }
  return { ok: true as const, texto: new TextDecoder().decode(bytes) };
}

function rolDe(valor: unknown): Rol | "" {
  return valor === "usuario" || valor === "asistente" ? valor : "";
}

function historialValido(valor: unknown): Mensaje[] | null {
  if (!Array.isArray(valor)) return null;
  const mensajes: Mensaje[] = [];
  for (const item of valor) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const claves = Object.keys(item);
    if (claves.length !== 2 || !claves.includes("rol") || !claves.includes("texto")) return null;
    const rol = rolDe((item as { rol: unknown }).rol);
    if (!rol) return null;
    const maximo = rol === "usuario" ? MAX_MENSAJE : MAX_ASISTENTE;
    if (!textoValido((item as { texto: unknown }).texto, maximo)) return null;
    mensajes.push({ rol, texto: String((item as { texto: string }).texto).trim() });
  }
  for (let i = 1; i < mensajes.length; i += 1) {
    if (mensajes[i].rol === mensajes[i - 1].rol) return null;
  }
  if (mensajes.length && mensajes.at(-1)?.rol !== "asistente") return null;
  return mensajes;
}

export function truncarHistorial(historial: Mensaje[]) {
  if (historial.length <= MAX_MENSAJES_HISTORIAL) return historial;
  return historial.slice(-MAX_MENSAJES_HISTORIAL);
}

export type ResultadoValidacion =
  | { ok: true; datos: ChatRequest; limite: boolean }
  | { ok: false };

export function validarSolicitud(valor: unknown): ResultadoValidacion {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return { ok: false };
  const cuerpo = valor as Record<string, unknown>;
  const claves = Object.keys(cuerpo);
  if (claves.some((clave) => clave !== "mensaje" && clave !== "historial" && clave !== "turno")) {
    return { ok: false };
  }
  if (!textoValido(cuerpo.mensaje, MAX_MENSAJE)) return { ok: false };
  const historial = historialValido(cuerpo.historial);
  if (!historial) return { ok: false };
  if (typeof cuerpo.turno !== "number" || !Number.isInteger(cuerpo.turno) || cuerpo.turno < 1) {
    return { ok: false };
  }
  const recortado = truncarHistorial(historial);
  const turnosUsuario = recortado.filter((item) => item.rol === "usuario").length;
  if (cuerpo.turno <= MAX_TURNO && cuerpo.turno < turnosUsuario + 1) return { ok: false };
  return {
    ok: true,
    limite: cuerpo.turno > MAX_TURNO,
    datos: {
      mensaje: String(cuerpo.mensaje).trim(),
      historial: recortado,
      turno: cuerpo.turno,
    },
  };
}

export function contentTypeJson(valor: string | null) {
  if (!valor) return false;
  return valor.split(";")[0].trim().toLowerCase() === "application/json";
}
