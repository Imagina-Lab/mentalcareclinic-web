/**
 * Textos del chat informativo de Inicio, aprobados por Editor.
 * El saludo se pinta en HTML; el servidor no lo genera.
 */

export const saludoApertura =
  "Hola. Soy el asistente informativo de MentalCareClinic. ¿Le gustaría que platiquemos sobre Estancia Residencial o Consulta Externa?";

export const advertenciasChat = {
  automatizado:
    "Este es un asistente informativo automatizado; no sustituye la atención médica ni psicológica.",
  datos:
    "Por favor, no comparta datos médicos, síntomas, diagnósticos ni datos de otras personas.",
  emergenciaAntes: "En caso de emergencia, llame al ",
  emergenciaEntre: " o a la Línea de la Vida (",
  emergenciaDespues: ").",
  privacidadAntes: "Consulte el ",
  privacidadEnlace: "Aviso de privacidad",
  privacidadDespues: ".",
  residencial:
    "Para las Estancias Residenciales puede agendar una cita de información sin costo por WhatsApp al 961 100 3707.",
  consulta:
    "Para Consulta Externa (área independiente), puede agendar su cita por WhatsApp al 961 369 2795.",
  nombre: "¿Con qué nombre de pila puedo dirigirme a usted?",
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
