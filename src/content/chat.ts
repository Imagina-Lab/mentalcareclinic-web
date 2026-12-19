/**
 * Textos del chat informativo de Inicio, aprobados por Editor.
 * El saludo se pinta en HTML; el servidor no lo genera.
 */

export const avisoChat =
  "Este es un asistente informativo automatizado; no sustituye la atención médica ni psicológica. Por favor, no escriba datos médicos, síntomas, diagnósticos ni datos de otras personas. En caso de emergencia, no use este chat: llame al 911 o a la Línea de la Vida (800 911 2000). Consulte el Aviso de privacidad.";

export const saludoChat = [
  "Hola. Soy el asistente virtual automatizado de MentalCareClinic y le brindo información general sobre nuestros servicios. No soy un profesional de la salud ni ofrezco atención médica o psicológica. Por favor, no comparta aquí datos médicos, síntomas, diagnósticos ni datos de otras personas; en caso de emergencia, llame al 911 o a la Línea de la Vida (800 911 2000).",
  "Para las Estancias Residenciales puede agendar una cita de información sin costo por WhatsApp al 961 100 3707. Para Consulta Externa (área independiente), puede agendar su cita por WhatsApp al 961 369 2795. ¿Con qué nombre de pila puedo dirigirme a usted?",
] as const;

export const chatUi = {
  etiquetaCampo: "Escriba su mensaje",
  enviar: "Enviar",
  whatsappApagado: "Escríbanos por WhatsApp",
  errorRed:
    "No pudimos enviar su mensaje. Inténtelo de nuevo más tarde o escríbanos por WhatsApp al 961 100 3707.",
  limiteSesion:
    "Esta conversación llegó al límite de mensajes. Puede continuar por WhatsApp al 961 100 3707.",
  maxTurnos: 12,
  maxMensaje: 500,
} as const;

export const chat = {
  aviso: avisoChat,
  saludo: saludoChat,
  ui: chatUi,
} as const;
