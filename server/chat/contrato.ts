export type Rol = "usuario" | "asistente";

export interface Mensaje {
  rol: Rol;
  texto: string;
}

export interface ChatRequest {
  mensaje: string;
  historial: Mensaje[];
  turno: number;
}

export type ChatResponse =
  | { tipo: "respuesta"; texto: string; turnosRestantes: number }
  | { tipo: "emergencia"; texto: string }
  | { tipo: "limite_sesion"; texto: string }
  | { tipo: "no_disponible"; texto: string };

export type CodigoError =
  | "solicitud_invalida"
  | "origen_no_permitido"
  | "demasiadas_solicitudes"
  | "metodo_no_permitido";

export interface ChatError {
  tipo: "error";
  codigo: CodigoError;
  mensaje: string;
}

export const TEXTOS = {
  emergencia:
    "Si usted o alguien más está en peligro, llame ahora al 911 o a la Línea de la Vida, 800 911 2000.",
  limiteSesion:
    "Esta conversación llegó al límite de mensajes. Puede continuar por WhatsApp al 961 100 3707.",
  noDisponible:
    "El asistente no está disponible en este momento. Escríbanos por WhatsApp al 961 100 3707.",
  solicitudInvalida: "No pudimos leer su mensaje. Revise el texto e inténtelo de nuevo.",
  origenNoPermitido: "Esta solicitud no está permitida.",
  metodoNoPermitido: "Este servicio solo acepta POST.",
} as const;

export const ENCABEZADOS_CHAT = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

export function respuestaJson(estado: number, cuerpo: ChatResponse | ChatError, extra?: Record<string, string>) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...ENCABEZADOS_CHAT, ...extra },
  });
}
