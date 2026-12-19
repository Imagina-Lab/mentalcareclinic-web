/**
 * Cliente del chat informativo. Solo se carga cuando PUBLIC_CHAT_ENABLED=1.
 * Contrato: POST /api/chat  { mensaje, historial, turno }
 * Las respuestas se pintan siempre con textContent.
 */

type Rol = "usuario" | "asistente";
type Mensaje = { rol: Rol; texto: string };

const MAX_TURNOS = 12;
const ERROR_RED =
  "No pudimos enviar su mensaje. Inténtelo de nuevo más tarde o escríbanos por WhatsApp al 961 100 3707.";
const LIMITE =
  "Esta conversación llegó al límite de mensajes. Puede continuar por WhatsApp al 961 100 3707.";

function raiz(): HTMLElement | null {
  const nodo = document.querySelector("[data-chat]");
  return nodo instanceof HTMLElement ? nodo : null;
}

function historialDe(caja: HTMLElement): Mensaje[] {
  const mensajes: Mensaje[] = [];
  for (const nodo of caja.querySelectorAll("[data-chat-historial] .chat-mensaje")) {
    const rol = nodo.classList.contains("chat-mensaje--usuario") ? "usuario" : "asistente";
    const texto = [...nodo.querySelectorAll("p")]
      .map((parrafo) => parrafo.textContent ?? "")
      .join("\n")
      .trim();
    if (texto) mensajes.push({ rol, texto });
  }
  return mensajes;
}

function pintar(caja: HTMLElement, rol: Rol, texto: string) {
  const historial = caja.querySelector("[data-chat-historial]");
  if (!(historial instanceof HTMLElement)) return;
  const bloque = document.createElement("div");
  bloque.className = `chat-mensaje chat-mensaje--${rol}`;
  const parrafo = document.createElement("p");
  parrafo.textContent = texto;
  bloque.append(parrafo);
  historial.append(bloque);
}

function estado(caja: HTMLElement, texto: string) {
  const nodo = caja.querySelector("[data-chat-estado]");
  if (!(nodo instanceof HTMLElement)) return;
  nodo.hidden = !texto;
  nodo.textContent = texto;
}

function cerrar(caja: HTMLElement, mensaje: string) {
  const campo = caja.querySelector("textarea");
  const boton = caja.querySelector("button[type='submit']");
  if (campo instanceof HTMLTextAreaElement) campo.disabled = true;
  if (boton instanceof HTMLButtonElement) boton.disabled = true;
  estado(caja, mensaje);
}

function textoDeRespuesta(datos: unknown): string {
  if (!datos || typeof datos !== "object") return "";
  const cuerpo = datos as Record<string, unknown>;
  for (const clave of ["respuesta", "mensaje", "texto"]) {
    if (typeof cuerpo[clave] === "string" && cuerpo[clave].trim()) return cuerpo[clave].trim();
  }
  return "";
}

function esLimite(datos: unknown, estadoHttp: number): boolean {
  if (estadoHttp === 409) return true;
  if (!datos || typeof datos !== "object") return false;
  const cuerpo = datos as Record<string, unknown>;
  return cuerpo.limite_sesion === true || cuerpo.error === "limite_sesion" || cuerpo.codigo === "limite_sesion";
}

async function enviar(caja: HTMLElement, mensaje: string, turno: number) {
  const historial = historialDe(caja);
  const respuesta = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mensaje, historial, turno }),
  });
  let datos: unknown = null;
  try {
    datos = await respuesta.json();
  } catch {
    datos = null;
  }
  return { respuesta, datos };
}

export function iniciarChat() {
  const caja = raiz();
  if (!caja) return;
  const formulario = caja.querySelector("[data-chat-form]");
  const campo = caja.querySelector("#chat-mensaje");
  if (!(formulario instanceof HTMLFormElement) || !(campo instanceof HTMLTextAreaElement)) return;

  let turno = 0;
  let ocupado = false;

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (ocupado || campo.disabled) return;
    const mensaje = campo.value.trim();
    if (!mensaje) return;
    if (turno >= MAX_TURNOS) {
      cerrar(caja, LIMITE);
      return;
    }

    ocupado = true;
    turno += 1;
    pintar(caja, "usuario", mensaje);
    campo.value = "";
    estado(caja, "");

    try {
      const { respuesta, datos } = await enviar(caja, mensaje, turno);
      if (esLimite(datos, respuesta.status) || turno >= MAX_TURNOS) {
        const texto = textoDeRespuesta(datos);
        if (texto) pintar(caja, "asistente", texto);
        cerrar(caja, LIMITE);
        return;
      }
      if (respuesta.status === 429 || respuesta.status === 503 || !respuesta.ok) {
        cerrar(caja, ERROR_RED);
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
    }
  });
}

iniciarChat();
