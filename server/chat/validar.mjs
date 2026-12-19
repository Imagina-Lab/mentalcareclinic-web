export const MAX_CUERPO = 16 * 1024;
export const MAX_MENSAJE = 500;
export const MAX_ASISTENTE = 900;
export const MAX_TURNO = 12;
export const MAX_MENSAJES_HISTORIAL = 16;

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function puntosDeCodigo(texto) {
  return [...texto].length;
}

function textoValido(texto, maximo) {
  if (typeof texto !== "string") return false;
  if (CONTROL.test(texto)) return false;
  const limpio = texto.trim();
  const largo = puntosDeCodigo(limpio);
  return largo >= 1 && largo <= maximo;
}

export async function leerCuerpoLimitado(request, tope = MAX_CUERPO) {
  if (!request.body) return { ok: true, texto: "" };
  const lector = request.body.getReader();
  const trozos = [];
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
      return { ok: false, motivo: "cuerpo" };
    }
    trozos.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, offset);
    offset += trozo.byteLength;
  }
  return { ok: true, texto: new TextDecoder().decode(bytes) };
}

function rolDe(valor) {
  return valor === "usuario" || valor === "asistente" ? valor : "";
}

function historialValido(valor) {
  if (!Array.isArray(valor)) return null;
  const mensajes = [];
  for (const item of valor) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const claves = Object.keys(item);
    if (claves.length !== 2 || !claves.includes("rol") || !claves.includes("texto")) return null;
    const rol = rolDe(item.rol);
    if (!rol) return null;
    const maximo = rol === "usuario" ? MAX_MENSAJE : MAX_ASISTENTE;
    if (!textoValido(item.texto, maximo)) return null;
    mensajes.push({ rol, texto: String(item.texto).trim() });
  }
  for (let i = 1; i < mensajes.length; i += 1) {
    if (mensajes[i].rol === mensajes[i - 1].rol) return null;
  }
  if (mensajes.length && mensajes.at(-1)?.rol !== "asistente") return null;
  return mensajes;
}

export function truncarHistorial(historial) {
  if (historial.length <= MAX_MENSAJES_HISTORIAL) return historial;
  return historial.slice(-MAX_MENSAJES_HISTORIAL);
}

export function validarSolicitud(valor) {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return { ok: false };
  const claves = Object.keys(valor);
  if (claves.some((clave) => clave !== "mensaje" && clave !== "historial" && clave !== "turno")) {
    return { ok: false };
  }
  if (!textoValido(valor.mensaje, MAX_MENSAJE)) return { ok: false };
  const historial = historialValido(valor.historial);
  if (!historial) return { ok: false };
  if (typeof valor.turno !== "number" || !Number.isInteger(valor.turno) || valor.turno < 1) {
    return { ok: false };
  }
  const recortado = truncarHistorial(historial);
  const turnosUsuario = recortado.filter((item) => item.rol === "usuario").length;
  if (valor.turno <= MAX_TURNO && valor.turno < turnosUsuario + 1) return { ok: false };
  return {
    ok: true,
    limite: valor.turno > MAX_TURNO,
    datos: {
      mensaje: String(valor.mensaje).trim(),
      historial: recortado,
      turno: valor.turno,
    },
  };
}

export function contentTypeJson(valor) {
  if (!valor) return false;
  return valor.split(";")[0].trim().toLowerCase() === "application/json";
}
