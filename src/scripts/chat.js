/**
 * Cliente del chat informativo. Solo se carga cuando PUBLIC_CHAT_ENABLED=1.
 * Contrato: POST /api/chat  { mensaje, historial, turno }
 * Las respuestas se pintan siempre con textContent.
 */

const MAX_TURNOS = 12;
const ERROR_RED =
  "No pudimos enviar su mensaje. Inténtelo de nuevo más tarde o escríbanos por WhatsApp al 961 100 3707.";
const LIMITE =
  "Esta conversación llegó al límite de mensajes. Puede continuar por WhatsApp al 961 100 3707.";

function raiz() {
  const nodo = document.querySelector("[data-chat]");
  return nodo instanceof HTMLElement ? nodo : null;
}

function historialDe(caja) {
  const mensajes = [];
  for (const nodo of caja.querySelectorAll("[data-chat-historial] .chat-mensaje:not([data-chat-saludo])")) {
    const rol = nodo.classList.contains("chat-mensaje--usuario") ? "usuario" : "asistente";
    const texto = [...nodo.querySelectorAll("p")]
      .map((parrafo) => parrafo.textContent ?? "")
      .join("\n")
      .trim();
    if (texto) mensajes.push({ rol, texto });
  }
  return mensajes;
}

function desplazarAlFinal(caja) {
  const historial = caja.querySelector("[data-chat-historial]");
  if (!(historial instanceof HTMLElement)) return;
  historial.scrollTop = historial.scrollHeight;
}

function mostrarInicioPaso2(caja) {
  const lista = caja.querySelector("[data-chat-historial]");
  const paso2 = caja.querySelector("[data-chat-paso='2']");
  if (!(lista instanceof HTMLElement) || !(paso2 instanceof HTMLElement)) return;
  const saludo = caja.querySelector("[data-chat-paso='1']");
  if (saludo instanceof HTMLElement && saludo.hidden) {
    lista.scrollTop = 0;
    return;
  }
  lista.scrollTop = Math.max(0, paso2.offsetTop - lista.offsetTop);
}

function pintar(caja, rol, texto) {
  const historial = caja.querySelector("[data-chat-historial]");
  if (!(historial instanceof HTMLElement)) return;
  const bloque = document.createElement("div");
  bloque.className = `chat-mensaje chat-mensaje--${rol}`;
  const parrafo = document.createElement("p");
  parrafo.textContent = texto;
  bloque.append(parrafo);
  historial.append(bloque);
  desplazarAlFinal(caja);
}

function estado(caja, texto) {
  const nodo = caja.querySelector("[data-chat-estado]");
  if (!(nodo instanceof HTMLElement)) return;
  nodo.hidden = !texto;
  nodo.textContent = texto;
}

function cerrar(caja, mensaje) {
  const campo = caja.querySelector("textarea");
  const boton = caja.querySelector("button[type='submit']");
  if (campo instanceof HTMLTextAreaElement) campo.disabled = true;
  if (boton instanceof HTMLButtonElement) boton.disabled = true;
  estado(caja, mensaje);
}

function textoDeRespuesta(datos) {
  if (!datos || typeof datos !== "object") return "";
  for (const clave of ["texto", "respuesta", "mensaje"]) {
    if (typeof datos[clave] === "string" && datos[clave].trim()) return datos[clave].trim();
  }
  return "";
}

function esLimite(datos, estadoHttp) {
  if (estadoHttp === 409) return true;
  if (!datos || typeof datos !== "object") return false;
  return (
    datos.tipo === "limite_sesion" ||
    datos.limite_sesion === true ||
    datos.error === "limite_sesion" ||
    datos.codigo === "limite_sesion"
  );
}

async function enviar(caja, mensaje, historial, turno) {
  const respuesta = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mensaje, historial, turno }),
  });
  let datos = null;
  try {
    datos = await respuesta.json();
  } catch {
    datos = null;
  }
  return { respuesta, datos };
}

function abrirPaso2(caja) {
  const iniciar = caja.querySelector("[data-chat-iniciar]");
  const saludo = caja.querySelector("[data-chat-paso='1']");
  const aviso = caja.querySelector("[data-chat-paso='2']");
  const formulario = caja.querySelector("[data-chat-form]");
  const campo = caja.querySelector("#chat-mensaje");
  const enviarBtn = formulario instanceof HTMLFormElement ? formulario.querySelector("button[type='submit']") : null;
  if (iniciar instanceof HTMLElement) iniciar.hidden = true;
  const bloqueInicio = caja.querySelector(".chat-iniciar");
  if (bloqueInicio instanceof HTMLElement) bloqueInicio.hidden = true;
  if (saludo instanceof HTMLElement) saludo.hidden = true;
  if (aviso instanceof HTMLElement) aviso.hidden = false;
  if (formulario instanceof HTMLFormElement) formulario.hidden = false;
  if (campo instanceof HTMLTextAreaElement) campo.disabled = false;
  if (enviarBtn instanceof HTMLButtonElement) enviarBtn.disabled = false;
  caja.dataset.chatPasoActual = "2";
  mostrarInicioPaso2(caja);
  if (campo instanceof HTMLTextAreaElement) campo.focus({ preventScroll: true });
}

export function iniciarChat() {
  const caja = raiz();
  if (!caja) return;
  const formulario = caja.querySelector("[data-chat-form]");
  const campo = caja.querySelector("#chat-mensaje");
  const iniciar = caja.querySelector("[data-chat-iniciar]");
  if (!(formulario instanceof HTMLFormElement) || !(campo instanceof HTMLTextAreaElement)) return;

  let turno = 0;
  let ocupado = false;
  let listo = false;

  if (iniciar instanceof HTMLButtonElement) {
    iniciar.addEventListener("click", () => {
      if (listo) return;
      listo = true;
      abrirPaso2(caja);
    });
  }

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!listo || ocupado || campo.disabled) return;
    const mensaje = campo.value.trim();
    if (!mensaje) return;
    if (turno >= MAX_TURNOS) {
      cerrar(caja, LIMITE);
      return;
    }

    const historial = historialDe(caja);
    ocupado = true;
    turno += 1;
    pintar(caja, "usuario", mensaje);
    campo.value = "";
    estado(caja, "");

    try {
      const { respuesta, datos } = await enviar(caja, mensaje, historial, turno);
      if (!respuesta.ok && !esLimite(datos, respuesta.status)) {
        cerrar(caja, ERROR_RED);
        return;
      }
      if (datos?.tipo === "no_disponible") {
        cerrar(caja, ERROR_RED);
        return;
      }
      if (esLimite(datos, respuesta.status)) {
        const texto = textoDeRespuesta(datos);
        if (texto) pintar(caja, "asistente", texto);
        cerrar(caja, LIMITE);
        return;
      }
      const texto = textoDeRespuesta(datos);
      if (!texto) {
        cerrar(caja, ERROR_RED);
        return;
      }
      pintar(caja, "asistente", texto);
      if (turno >= MAX_TURNOS) cerrar(caja, LIMITE);
    } catch {
      cerrar(caja, ERROR_RED);
    } finally {
      ocupado = false;
      if (!campo.disabled) campo.focus({ preventScroll: true });
    }
  });
}

iniciarChat();
