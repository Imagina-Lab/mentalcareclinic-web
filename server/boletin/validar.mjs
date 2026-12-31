export const MAX_CUERPO = 2 * 1024;
export const MAX_CORREO = 254;

const ACCIONES = new Set(["suscribir", "confirmar", "baja"]);

export function contentTypeJson(valor) {
  if (!valor) return false;
  return valor.split(";")[0].trim().toLowerCase() === "application/json";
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

export function normalizarCorreo(valor) {
  if (typeof valor !== "string") return "";
  if (/[\r\n]/.test(valor)) return "";
  const correo = valor.trim().toLowerCase();
  if (!correo || correo.length > MAX_CORREO) return "";
  if (/\s/.test(correo)) return "";
  const partes = correo.split("@");
  if (partes.length !== 2) return "";
  const [local, dominio] = partes;
  if (!local || !dominio) return "";
  if (!dominio.includes(".")) return "";
  if (dominio.startsWith(".") || dominio.endsWith(".") || dominio.includes("..")) return "";
  return correo;
}

export function validarSolicitud(valor) {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return { ok: false };
  const accion = valor.accion;
  if (!ACCIONES.has(accion)) return { ok: false };

  if (accion === "suscribir") {
    if (valor.consentimiento !== true) return { ok: false };
    const correo = normalizarCorreo(valor.correo);
    if (!correo) return { ok: false };
    return { ok: true, datos: { accion, correo } };
  }

  if (typeof valor.token !== "string" || !valor.token.trim()) return { ok: false };
  return { ok: true, datos: { accion, token: valor.token.trim() } };
}
