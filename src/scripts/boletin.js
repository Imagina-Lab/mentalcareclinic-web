/**
 * Cliente de Publicaciones. El formulario no se envía de forma nativa:
 * form-action de la CSP es 'none'. Confirmar y baja solo corren al pulsar el botón.
 */

const ERROR_RED = "No pudimos procesar la solicitud. Revise los datos e inténtelo de nuevo.";

function region(nodo) {
  return nodo instanceof HTMLElement ? nodo : null;
}

function tokenDeLaUrl() {
  return new URLSearchParams(window.location.search).get("t") ?? "";
}

async function pedir(cuerpo) {
  const respuesta = await fetch("/api/boletin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  let json = null;
  try {
    json = await respuesta.json();
  } catch {
    json = null;
  }
  return { respuesta, json };
}

function pintarEstado(nodo, texto, extra) {
  if (!nodo) return;
  nodo.replaceChildren();
  const parrafo = document.createElement("p");
  parrafo.textContent = texto;
  nodo.append(parrafo);
  if (extra) nodo.append(extra);
}

function enlaceSimulado(url, texto) {
  if (!url) return null;
  const p = document.createElement("p");
  const a = document.createElement("a");
  a.href = url;
  a.textContent = texto;
  p.append(a);
  return p;
}

function iniciarSuscripcion() {
  const form = document.querySelector("[data-boletin-form]");
  if (!(form instanceof HTMLFormElement)) return;
  const estado = region(document.querySelector("[data-boletin-estado]"));
  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const datos = new FormData(form);
    const correo = String(datos.get("correo") ?? "");
    const consentimiento = datos.get("consentimiento") === "true";
    try {
      const { json } = await pedir({ accion: "suscribir", correo, consentimiento });
      if (!json || json.ok !== true) {
        pintarEstado(estado, json?.mensaje || ERROR_RED);
        return;
      }
      pintarEstado(
        estado,
        json.mensaje,
        enlaceSimulado(json.simulacion?.confirmarUrl, "Abrir la página de confirmación simulada"),
      );
    } catch {
      pintarEstado(estado, ERROR_RED);
    }
  });
}

function iniciarToken(accion, botonSel, estadoSel, textoEnlace, claveUrl) {
  const boton = document.querySelector(botonSel);
  if (!(boton instanceof HTMLButtonElement)) return;
  const estado = region(document.querySelector(estadoSel));
  boton.addEventListener("click", async () => {
    const token = tokenDeLaUrl();
    boton.disabled = true;
    try {
      const { json } = await pedir({ accion, token });
      if (!json || json.ok !== true) {
        pintarEstado(estado, json?.mensaje || ERROR_RED);
        boton.disabled = false;
        return;
      }
      pintarEstado(estado, json.mensaje, enlaceSimulado(json.simulacion?.[claveUrl], textoEnlace));
    } catch {
      pintarEstado(estado, ERROR_RED);
      boton.disabled = false;
    }
  });
}

function iniciarImpresion() {
  const boton = document.querySelector("[data-boletin-imprimir]");
  if (!(boton instanceof HTMLButtonElement)) return;
  boton.addEventListener("click", () => {
    window.print();
  });
}

iniciarSuscripcion();
iniciarToken(
  "confirmar",
  "[data-boletin-confirmar]",
  "[data-boletin-estado]",
  "Abrir la página de baja simulada",
  "bajaUrl",
);
iniciarToken("baja", "[data-boletin-baja]", "[data-boletin-estado]", "", "");
iniciarImpresion();
