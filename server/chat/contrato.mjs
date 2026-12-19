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
};

export const ENCABEZADOS_CHAT = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export function respuestaJson(estado, cuerpo, extra) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...ENCABEZADOS_CHAT, ...extra },
  });
}
