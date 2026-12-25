export const TEXTOS = {
  suscribir:
    "Si la dirección es válida y requiere confirmación, recibirás un enlace para completar tu suscripción.",
  confirmar: "Tu suscripción está activa. Recibirás una edición al mes.",
  baja: "Cancelaste tu suscripción al boletín de MentalCareClinic.",
  solicitudInvalida: "No pudimos procesar la solicitud. Revise los datos e inténtelo de nuevo.",
  origenNoPermitido: "Esta solicitud no está permitida.",
  metodoNoPermitido: "Este servicio solo acepta POST.",
  noDisponible: "La suscripción al boletín no está disponible en este momento.",
  enlaceVencido:
    "Este enlace ya no es válido. Puedes solicitar uno nuevo desde la sección Publicaciones.",
};

export const ENCABEZADOS_BOLETIN = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

export function respuestaJson(estado, cuerpo, extra) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...ENCABEZADOS_BOLETIN, ...extra },
  });
}
