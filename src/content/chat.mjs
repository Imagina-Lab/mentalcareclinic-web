/**
 * Textos del chat informativo de Inicio, aprobados por Editor.
 * El saludo se pinta en HTML; el servidor no lo genera.
 */

export const saludoApertura =
  "Hola, soy LuzMar, el asistente virtual de MentalCareClinic. ¿Le gustaría que platiquemos sobre nuestros servicios o especialidades?";

export const advertenciasChat = {
  avisoAntes:
    "Este es un asistente virtual; no sustituye la atención médica ni psicológica. Por favor, no comparta datos médicos ni datos personales. En caso de emergencia, llame al ",
  emergenciaEntre: " o a la Línea de la Vida (",
  emergenciaDespues: "). Consulte el ",
  privacidadEnlace: "Aviso de privacidad",
  privacidadDespues: ".",
  residencialAntes:
    "Para las Estancias Residenciales puede agendar una cita de información sin costo por WhatsApp al ",
  residencialDespues: ". ",
  consultaAntes: "Para Consulta Externa (área independiente), puede agendar su cita por WhatsApp al ",
  consultaDespues: ".",
  residencialNumero: "961 100 3707",
  consultaNumero: "961 369 2795",
  whatsappResidencial: "https://wa.me/529611003707",
  whatsappConsulta: "https://wa.me/529613692795",
};

export const chatUi = {
  iniciar: "Iniciar charla",
  etiquetaCampo: "Escriba su mensaje",
  enviar: "Enviar",
  respaldoTitulo: "Para informes, puede llamarnos o escribirnos por WhatsApp.",
  respaldoResidencial:
    "Estancia Residencial: cita de información sin costo. WhatsApp o llamada al 961 100 3707.",
  respaldoConsulta:
    "Consulta Externa (área independiente). Puede agendar su cita al 961 369 2795.",
  errorRed:
    "No pudimos enviar su mensaje. Inténtelo de nuevo más tarde o escríbanos por WhatsApp al 961 100 3707.",
  limiteSesion:
    "Esta conversación llegó al límite de mensajes. Puede continuar por WhatsApp al 961 100 3707.",
  maxTurnos: 12,
  maxMensaje: 500,
};

export const chat = {
  apertura: saludoApertura,
  advertencias: advertenciasChat,
  ui: chatUi,
};
