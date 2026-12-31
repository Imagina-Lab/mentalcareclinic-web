export const COOKIE_NOMBRE = "mcc_donaciones_demo";
export const COOKIE_PATH = "/api/donaciones";
export const COOKIE_MAX_BYTES = 3200;
export const TTL_SEGUNDOS = 24 * 60 * 60;
export const MAX_OPS = 10;
export const MAX_IK = 16;
export const MAX_WH = 16;
export const MAX_CUERPO = 16 * 1024;
export const COMISION_PORCENTAJE = 0.0395;
export const COMISION_FIJA = 4;
export const MONEDA = "MXN";
export const RECEPTOR_SIMULADO = "SIM-RECEPTOR-MCC";
export const RETENCION_SANDBOX_DIAS = 30;
export const ROTULO_SANDBOX = "Sandbox · Sin cargos reales";
export const ROTULO_SIMULADO = "Pruebas de PayPal · Sin cargos reales";
export const ESPACIO_MCC_DONACIONES = "8f3c1a70-6b2e-5d91-9c4a-7e1f0b8d2a45";
export const HOST_PAYPAL_SANDBOX = "https://api-m.sandbox.paypal.com";
export const ORIGEN_APROBACION_SANDBOX = "https://www.sandbox.paypal.com";
export const PAYPAL_TIMEOUT_MS = 8000;

export const RUBROS = ["valoraciones", "tratamientos", "estancia_residencial", "donde_mas_se_necesite"];

export const PREFIJO_RUBRO = {
  valoraciones: "VA",
  tratamientos: "TR",
  estancia_residencial: "ER",
  donde_mas_se_necesite: "DM",
};

export const RUBROS_INICIALES = {
  valoraciones: { saldo: 2000, meta: 5000, cubierto: false },
  tratamientos: { saldo: 3500, meta: 8000, cubierto: false },
  estancia_residencial: { saldo: 4500, meta: 10000, cubierto: false },
  donde_mas_se_necesite: { saldo: 1500, meta: 10000, cubierto: false },
};

export const ESTADOS_OP = [
  "creada",
  "en_revision",
  "confirmada",
  "cancelada",
  "rechazada",
  "discrepancia",
  "reembolsada",
  "aprobada",
];

export const RESULTADOS_RESOLVER = [
  "exito",
  "cancelar",
  "rechazar",
  "en_revision",
  "monto_incorrecto",
  "receptor_incorrecto",
];

export const TEXTOS = {
  gracias: "Gracias por apoyar el acceso al cuidado de la salud mental",
  aclaracion: "Esta prueba no generó un cargo ni tiene efectos fiscales",
  enRevision: "Aportación en revisión",
  metodoNoPermitido: "Este servicio no acepta ese método.",
  origenNoPermitido: "Esta solicitud no está permitida.",
  solicitudInvalida: "No pudimos leer la solicitud.",
  estadoInvalido: "El estado de la demostración no es válido.",
  cobrosReales: "Los cobros reales están bloqueados en este prototipo.",
  prototipoProduccion: "El prototipo de donaciones no está habilitado en producción.",
  sandboxNoConfigurado: "PayPal Sandbox no está configurado.",
  baseNoConfigurada: "La base de donaciones no está configurada.",
  paypalNoDisponible: "PayPal Sandbox no está disponible.",
  accionNoDisponible: "Esta acción no está disponible en este modo.",
  reembolsoSandbox: "En Sandbox el reembolso se hace desde la cuenta de PayPal.",
  ordenNoCapturable: "La orden no está lista para capturarse.",
  ordenNoCoincide: "La orden no coincide con el monto o el destino.",
  rubroCubierto: "Este destino está cubierto y su captación está pausada.",
  discrepancia: "La verificación del pago no coincide con la orden.",
  noConfirmada: "La operación no está confirmada.",
  firmaWebhook: "La firma del aviso no es válida.",
  errorTemporal: "El servicio no está disponible de forma temporal.",
};

export const ENCABEZADOS_DONACIONES = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

export function respuestaJson(estado, cuerpo, extra) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...ENCABEZADOS_DONACIONES, ...extra },
  });
}

export function redondearMxn(valor) {
  return Math.round(Number(valor) * 100) / 100;
}

export function comisionDemo(montoMxn) {
  return redondearMxn(montoMxn * COMISION_PORCENTAJE + COMISION_FIJA);
}

export function netoDemo(montoMxn) {
  return redondearMxn(montoMxn - comisionDemo(montoMxn));
}

export function esRubro(valor) {
  return RUBROS.includes(valor);
}

export function montoValido(valor) {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor <= 0) return false;
  const centavos = Math.round(valor * 100);
  if (!Number.isSafeInteger(centavos)) return false;
  return Math.abs(valor * 100 - centavos) < 1e-6;
}

export function eventoIdValido(valor) {
  return typeof valor === "string" && /^[A-Za-z0-9._:-]{4,128}$/.test(valor);
}

export function referenciaValida(valor) {
  return typeof valor === "string" && /^MCC-FOND-(VA|TR|ER|DM)-[0-9A-F]{8}$/.test(valor);
}

export function ordenIdSimuladoValido(valor) {
  return typeof valor === "string" && /^SIM-ORD-[0-9A-F]{8}$/.test(valor);
}

export function ordenIdPayPalValido(valor) {
  return typeof valor === "string" && /^[A-Z0-9]{1,36}$/.test(valor);
}

export function ordenIdValido(valor) {
  return ordenIdSimuladoValido(valor) || ordenIdPayPalValido(valor);
}

export function rotuloDeModo(modo) {
  return modo === "sandbox" ? ROTULO_SANDBOX : ROTULO_SIMULADO;
}

export function sandboxCredencialesListas(env = process.env) {
  return Boolean(
    String(env.PAYPAL_SANDBOX_CLIENT_ID ?? "").trim() &&
      String(env.PAYPAL_SANDBOX_CLIENT_SECRET ?? "").trim() &&
      String(env.PAYPAL_SANDBOX_WEBHOOK_ID ?? "").trim() &&
      String(env.PAYPAL_SANDBOX_MERCHANT_ID ?? "").trim(),
  );
}

export function origenRetornoSandbox(env = process.env) {
  const rama = String(env.VERCEL_BRANCH_URL ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "");
  if (rama) return `https://${rama}`;
  return "";
}

export function idempotencyValida(valor) {
  return typeof valor === "string" && /^[A-Za-z0-9._:-]{8,80}$/.test(valor);
}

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

export function modoPayPal(env = process.env) {
  const crudo = String(env.PAYPAL_MODE ?? "").trim().toLowerCase();
  if (!crudo) return "simulado";
  return crudo;
}

export function modoPermitido(modo) {
  return modo === "simulado" || modo === "sandbox";
}

export function hostProduccion(request) {
  const host = String(request.headers.get("host") ?? "")
    .split(":")[0]
    .trim()
    .toLowerCase();
  return host === "mentalcareclinic.com" || host.endsWith(".mentalcareclinic.com");
}

export function entornoBloqueado(request, env = process.env) {
  if (env.VERCEL_ENV === "production") {
    return { codigo: "prototipo_no_habilitado_en_produccion", mensaje: TEXTOS.prototipoProduccion };
  }
  if (hostProduccion(request)) {
    return { codigo: "prototipo_no_habilitado_en_produccion", mensaje: TEXTOS.prototipoProduccion };
  }
  const modo = modoPayPal(env);
  if (!modoPermitido(modo)) {
    return { codigo: "cobros_reales_bloqueados", mensaje: TEXTOS.cobrosReales };
  }
  return null;
}

export function rubrosIniciales() {
  return structuredClone(RUBROS_INICIALES);
}

export function operacionPublica(op) {
  return {
    id: op.id,
    folio: op.folio,
    ref: op.ref,
    rubro: op.rubro,
    monto: op.monto,
    comision: op.comision,
    neto: op.neto,
    estado: op.estado,
    contabilizada: op.contabilizada,
    creadaEn: op.creadaEn,
  };
}
