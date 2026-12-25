export const TEXTOS = {
  suscribir:
    "Si la dirección es válida y requiere confirmación, recibirá un enlace para completar su suscripción.",
  confirmar: "Su suscripción está activa. Recibirá una edición al mes.",
  baja: "Canceló su suscripción al boletín de MentalCareClinic.",
  solicitudInvalida: "No pudimos procesar la solicitud. Revise los datos e inténtelo de nuevo.",
  origenNoPermitido: "Esta solicitud no está permitida.",
  metodoNoPermitido: "Este servicio solo acepta POST.",
  noDisponible: "La suscripción al boletín no está disponible en este momento.",
  enlaceVencido:
    "Este enlace ya no es válido. Puede solicitar uno nuevo desde la sección Publicaciones.",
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
