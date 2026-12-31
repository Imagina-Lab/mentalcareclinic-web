/**
 * Cliente del prototipo privado /donaciones.
 * Solo llama a /api/donaciones y, en la demostración, a /api/donaciones-webhook.
 * No usa /api/chat ni destinos externos.
 */

const CLAVE = "mcc_donaciones_seleccion";
const ORIGEN_PAYPAL_SANDBOX = "https://www.sandbox.paypal.com";
let modoServidor = "simulado";
const TEXTOS = {
  gracias: "Gracias por apoyar el acceso al cuidado de la salud mental",
  aclaracion: "Esta prueba no generó un cargo ni tiene efectos fiscales",
  revision: "Aportación en revisión",
};

const NOMBRES = {
  valoraciones: "Valoraciones",
  tratamientos: "Tratamientos",
  estancia_residencial: "Estancia residencial",
  donde_mas_se_necesite: "Donde más se necesite",
};

const ETIQUETAS_ESTADO = {
  creada: "Creada",
  confirmada: "Confirmada",
  en_revision: "En revisión",
  cancelada: "Cancelada",
  rechazada: "Rechazada",
  discrepancia: "Discrepancia",
  reembolsada: "Reembolsada",
};

const LUZMAR = {
  fondo:
    "El Fondo para el Cuidado Mental reúne aportaciones voluntarias únicas en pesos mexicanos. Usted elige un destino y la asociación asigna los apoyos con criterios de necesidad. Esta página es un prototipo de prueba: no hay cargos reales.",
  destinos:
    "Hay cuatro destinos: Valoraciones, Tratamientos, Estancia residencial y Donde más se necesite. Si un rubro está cubierto, su captación se pausa y puede elegir otro. Los fondos no se reasignan en automático.",
  fiscal:
    "En el piloto la asociación absorbe las comisiones. «El amor lo-cura todo, A.C.» no es, por ahora, donataria autorizada por el SAT. Los donativos no son deducibles de impuestos y no emitimos CFDI de donativo. Recibirá únicamente el comprobante de pago de PayPal, que no es un comprobante fiscal. Para más información, escriba a info@mentalcareclinic.com.",
  privacidad:
    "Puede consultar el aviso de privacidad sin donar. Cartas del patio es opcional, posterior a la aportación y con casilla desmarcada. Esta demostración no pide datos de salud ni de pago.",
  cartas:
    "Cartas del patio es voluntario. Omitir o retirar el permiso no afecta la aportación ni el apoyo. Puede no haber mensaje. No se identifica a la persona apoyada.",
  canales:
    "Para Estancias Residenciales puede escribir por WhatsApp al 961 100 3707. Para Consulta Externa, use la página de Consulta Externa. Correo institucional: info@mentalcareclinic.com.",
};

const BLOQUEOS = {
  obra_sin_licencia: "La obra no tiene licencia. No se puede avanzar al paso 3.",
  riesgo_identificacion: "Persiste un riesgo de identificación. Solo se muestra el agradecimiento institucional.",
  sin_carta: "No hay carta autorizada. Solo se muestra el agradecimiento institucional.",
  enlace_vencido: "El enlace privado está vencido. No se muestra el contenido.",
  permiso_revocado: "El permiso fue retirado. No se muestra el contenido.",
  respuesta_bloqueada: "La respuesta está bloqueada porque incluye contacto, datos personales, dinero, visitas o consejos clínicos.",
};

let tokenEstado = "";
let ocupado = false;
let ultimoEventoWebhook = "";

function raiz() {
  const nodo = document.querySelector("[data-donaciones]");
  return nodo instanceof HTMLElement ? nodo : null;
}

function leerSeleccion() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE) || "{}") || {};
  } catch {
    return {};
  }
}

function guardarSeleccion(parcial) {
  const actual = { ...leerSeleccion(), ...parcial };
  sessionStorage.setItem(CLAVE, JSON.stringify(actual));
  return actual;
}

function claveIdempotente(prefijo) {
  const sel = leerSeleccion();
  const campo = `ik_${prefijo}`;
  if (typeof sel[campo] === "string" && sel[campo].length >= 8) return sel[campo];
  const valor = `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  guardarSeleccion({ [campo]: valor });
  return valor;
}

function montoDe(valor) {
  const limpio = String(valor ?? "")
    .trim()
    .replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const numero = Number(limpio);
  if (!Number.isFinite(numero) || numero <= 0) return null;
  return Math.round(numero * 100) / 100;
}

function formatoMxn(valor) {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(valor);
}

async function pedir(url, opciones = {}) {
  const headers = { ...(opciones.headers || {}) };
  if (tokenEstado) headers["X-Donaciones-Estado"] = tokenEstado;
  const respuesta = await fetch(url, {
    credentials: "same-origin",
    ...opciones,
    headers,
  });
  const nuevo = respuesta.headers.get("X-Donaciones-Estado");
  if (nuevo) tokenEstado = nuevo;
  let cuerpo = null;
  try {
    cuerpo = await respuesta.json();
  } catch {
    cuerpo = null;
  }
  return { respuesta, cuerpo };
}

async function apiGet(ordenId) {
  const query = ordenId ? `?ordenId=${encodeURIComponent(ordenId)}` : "";
  return pedir(`/api/donaciones${query}`, { method: "GET" });
}

async function apiPost(cuerpo) {
  return pedir("/api/donaciones", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}

function tituloDelPaso(nombre) {
  if (nombre === "seleccion") return document.querySelector(".don-portada h1");
  if (nombre === "revision") return document.querySelector(".don-revision h2");
  if (nombre === "paypal") return document.querySelector(".don-paypal h2");
  if (nombre === "resultado") return document.querySelector("[data-resultado-titulo]");
  return null;
}

function enfocarTituloPaso(nombre) {
  const titulo = tituloDelPaso(nombre);
  if (!(titulo instanceof HTMLElement)) return;
  if (!titulo.hasAttribute("tabindex")) titulo.setAttribute("tabindex", "-1");
  titulo.focus({ preventScroll: true });
}

let turnoScrollPaso = 0;
let scrollBehaviorPrevio = null;

function aterrizarEnPaso(nombre, opciones = {}) {
  const html = document.documentElement;
  if (scrollBehaviorPrevio === null) scrollBehaviorPrevio = html.style.scrollBehavior;
  html.style.scrollBehavior = "auto";
  window.scrollTo({ top: 0, behavior: "instant" });
  if (opciones.enfocar !== false) enfocarTituloPaso(nombre);
  const turno = ++turnoScrollPaso;
  const enfocar = opciones.enfocar !== false;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (turno !== turnoScrollPaso) return;
      window.scrollTo({ top: 0, behavior: "instant" });
      if (enfocar) enfocarTituloPaso(nombre);
      html.style.scrollBehavior = scrollBehaviorPrevio ?? "";
      scrollBehaviorPrevio = null;
    });
  });
}

function mostrarPaso(nombre, opciones = {}) {
  const caja = raiz();
  if (!caja) return;
  for (const nodo of caja.querySelectorAll("[data-paso]")) {
    if (!(nodo instanceof HTMLElement)) continue;
    nodo.hidden = nodo.getAttribute("data-paso") !== nombre;
  }
  guardarSeleccion({ paso: nombre });
  aterrizarEnPaso(nombre, opciones);
}

function ocultarMensajeSiDuplicaTitulo() {
  const titulo = document.querySelector("[data-resultado-titulo]");
  const mensaje = document.querySelector("[data-resultado-mensaje]");
  if (!(mensaje instanceof HTMLElement)) return;
  const textoMensaje = (mensaje.textContent || "").trim();
  const textoTitulo = (titulo?.textContent || "").trim();
  if (!textoMensaje || textoMensaje === textoTitulo) {
    mensaje.hidden = true;
    mensaje.textContent = "";
    return;
  }
  mensaje.hidden = false;
}

function textoEstado(nodo, texto) {
  if (nodo) nodo.textContent = texto;
}

function pintarRotulo(cuerpo) {
  const rotulo = typeof cuerpo?.rotulo === "string" ? cuerpo.rotulo.trim() : "";
  if (!rotulo) return;
  document.querySelectorAll("[data-distintivo]").forEach((nodo) => {
    nodo.textContent = rotulo;
  });
}

function aplicarModo(cuerpo) {
  modoServidor = cuerpo?.modo === "sandbox" ? "sandbox" : "simulado";
  pintarRotulo(cuerpo);
  const sandbox = modoServidor === "sandbox";
  document.querySelectorAll("[data-simulacion]").forEach((nodo) => {
    if (nodo instanceof HTMLElement) nodo.hidden = sandbox;
  });
  const continuar = document.querySelector("[data-continuar-sandbox]");
  if (continuar instanceof HTMLElement) continuar.hidden = !sandbox;
}

function urlAprobacionSegura(valor) {
  try {
    const url = new URL(String(valor ?? ""));
    return url.origin === ORIGEN_PAYPAL_SANDBOX ? url.href : "";
  } catch {
    return "";
  }
}

function avisoServidor(mensaje) {
  const texto = mensaje || "No pudimos completar la solicitud.";
  textoEstado(document.querySelector("[data-estado-paypal]"), texto);
  textoEstado(document.querySelector("[data-estado-seleccion]"), texto);
}

async function continuarSandbox() {
  if (ocupado) return;
  ocupado = true;
  const estado = document.querySelector("[data-estado-paypal]");
  try {
    const sel = leerSeleccion();
    const crear = await apiPost({
      accion: "crear_orden",
      rubro: sel.rubro,
      montoMxn: Number(sel.monto),
      idempotencyKey: claveIdempotente("crear"),
    });
    pintarRotulo(crear.cuerpo);
    if (!crear.respuesta.ok) {
      avisoServidor(crear.cuerpo?.mensaje);
      return;
    }
    const destino = urlAprobacionSegura(crear.cuerpo?.urlAprobacion);
    if (!destino) {
      avisoServidor(crear.cuerpo?.mensaje || "PayPal Sandbox no está disponible.");
      return;
    }
    if (crear.cuerpo?.operacion?.id) {
      guardarSeleccion({ ordenId: crear.cuerpo.operacion.id, estadoOp: crear.cuerpo.operacion.estado || "creada", paso: "paypal" });
    }
    window.location.assign(destino);
  } finally {
    ocupado = false;
  }
}

async function regresarDePayPal() {
  const params = new URLSearchParams(window.location.search);
  const paypal = params.get("paypal");
  const token = params.get("token") || "";
  if (paypal !== "retorno" && paypal !== "cancelado") return false;
  window.history.replaceState({}, "", "/donaciones");
  if (!token) {
    avisoServidor("No pudimos leer la solicitud.");
    mostrarPaso("paypal");
    return true;
  }
  const hecho = await apiPost({
    accion: paypal === "cancelado" ? "cancelar_orden" : "capturar_orden",
    ordenId: token,
  });
  pintarRotulo(hecho.cuerpo);
  if (hecho.cuerpo?.operacion) {
    pintarResultado(hecho.cuerpo);
    aplicarRubros(hecho.cuerpo);
    pintarCartas(hecho.cuerpo?.cartas);
    return true;
  }
  avisoServidor(hecho.cuerpo?.mensaje || "No pudimos leer la solicitud.");
  mostrarPaso("paypal");
  return true;
}

function aplicarRubros(cuerpo) {
  if (!cuerpo?.rubros) return;
  for (const [id, rubro] of Object.entries(cuerpo.rubros)) {
    const estado = document.querySelector(`[data-rubro-estado="${id}"]`);
    const insignia = document.querySelector(`[data-rubro-insignia="${id}"]`);
    const radio = document.querySelector(`[data-rubro="${id}"]`);
    const tarjeta = radio instanceof HTMLElement ? radio.closest(".don-tarjeta") : null;
    if (estado) {
      estado.textContent = rubro.cubierto
        ? "Captación pausada. Puede elegir otro de forma voluntaria."
        : `Saldo de prueba: ${formatoMxn(rubro.saldo)}`;
    }
    if (insignia instanceof HTMLElement) insignia.hidden = !rubro.cubierto;
    if (tarjeta instanceof HTMLElement) tarjeta.classList.toggle("don-tarjeta--cubierta", Boolean(rubro.cubierto));
    if (radio instanceof HTMLInputElement) {
      radio.disabled = Boolean(rubro.cubierto);
      if (rubro.cubierto && radio.checked) radio.checked = false;
    }
  }
}

function restaurarSeleccion() {
  const sel = leerSeleccion();
  if (sel.rubro) {
    const radio = document.querySelector(`[data-rubro="${sel.rubro}"]`);
    if (radio instanceof HTMLInputElement && !radio.disabled) radio.checked = true;
  }
  const monto = document.querySelector("[data-monto]");
  if (monto instanceof HTMLInputElement && sel.monto) monto.value = String(sel.monto);
  if (sel.paso && sel.paso !== "seleccion") mostrarPaso(sel.paso, { enfocar: false });
  else mostrarPaso("seleccion", { enfocar: false });
  if (sel.paso === "revision" || sel.paso === "paypal") llenarRevision();
  if (sel.ordenId && (sel.paso === "resultado" || sel.paso === "paypal")) {
    consultarOrden(sel.ordenId, false);
  }
}

function llenarRevision() {
  const sel = leerSeleccion();
  const destino = document.querySelector("[data-rev-destino]");
  const monto = document.querySelector("[data-rev-monto]");
  if (destino) destino.textContent = NOMBRES[sel.rubro] || "";
  if (monto) monto.textContent = sel.monto ? `${formatoMxn(Number(sel.monto))} MXN` : "";
}

function pintarResultado(cuerpo) {
  const op = cuerpo?.operacion;
  if (!op) return;
  mostrarPaso("resultado", { enfocar: false });
  const titulo = document.querySelector("[data-resultado-titulo]");
  const mensaje = document.querySelector("[data-resultado-mensaje]");
  const aclaracion = document.querySelector("[data-resultado-aclaracion]");
  const folio = document.querySelector("[data-res-folio]");
  const destino = document.querySelector("[data-res-destino]");
  const monto = document.querySelector("[data-res-monto]");
  const estado = document.querySelector("[data-res-estado]");
  const cartas = document.querySelector("[data-cartas-donante]");
  const reembolso = document.querySelector("[data-reembolsar]");
  const tardio = document.querySelector("[data-webhook-tardio]");
  const duplicado = document.querySelector("[data-webhook-duplicado]");

  if (folio) folio.textContent = op.folio || "Sin folio";
  if (destino) destino.textContent = NOMBRES[op.rubro] || op.rubro;
  if (monto) monto.textContent = `${formatoMxn(op.monto)} MXN`;
  if (estado instanceof HTMLElement) {
    estado.dataset.estado = op.estado || "";
    estado.textContent = ETIQUETAS_ESTADO[op.estado] || op.estado;
  }
  if (cartas instanceof HTMLElement) cartas.hidden = true;
  if (reembolso instanceof HTMLElement) reembolso.hidden = true;
  if (tardio instanceof HTMLElement) tardio.hidden = true;
  if (duplicado instanceof HTMLElement) duplicado.hidden = true;

  if (op.estado === "confirmada") {
    if (titulo) titulo.textContent = TEXTOS.gracias;
    if (mensaje instanceof HTMLElement) mensaje.textContent = TEXTOS.gracias;
    if (aclaracion) aclaracion.textContent = TEXTOS.aclaracion;
    if (cartas instanceof HTMLElement) cartas.hidden = false;
    if (reembolso instanceof HTMLElement) reembolso.hidden = modoServidor === "sandbox";
    if (tardio instanceof HTMLElement) tardio.hidden = true;
    if (duplicado instanceof HTMLElement) duplicado.hidden = true;
  } else if (op.estado === "en_revision") {
    if (titulo) titulo.textContent = TEXTOS.revision;
    if (mensaje instanceof HTMLElement) mensaje.textContent = TEXTOS.revision;
    if (aclaracion) aclaracion.textContent = "Consulte el estado antes de intentar de nuevo. Esta prueba no acredita saldo.";
    if (cartas instanceof HTMLElement) cartas.hidden = true;
    if (reembolso instanceof HTMLElement) reembolso.hidden = true;
    if (tardio instanceof HTMLElement) tardio.hidden = false;
    if (duplicado instanceof HTMLElement) duplicado.hidden = false;
  } else if (op.estado === "cancelada") {
    if (titulo) titulo.textContent = "Aportación cancelada";
    if (mensaje instanceof HTMLElement) {
      mensaje.textContent = "La prueba se canceló. No se modificó el saldo del rubro.";
    }
    if (aclaracion) aclaracion.textContent = TEXTOS.aclaracion;
    if (cartas instanceof HTMLElement) cartas.hidden = true;
    if (reembolso instanceof HTMLElement) reembolso.hidden = true;
  } else if (op.estado === "rechazada") {
    if (titulo) titulo.textContent = "Aportación rechazada";
    if (mensaje instanceof HTMLElement) {
      mensaje.textContent = "La prueba fue rechazada. No se modificó el saldo del rubro.";
    }
    if (aclaracion) aclaracion.textContent = TEXTOS.aclaracion;
    if (cartas instanceof HTMLElement) cartas.hidden = true;
  } else if (op.estado === "discrepancia") {
    if (titulo) titulo.textContent = "La verificación no coincide";
    if (mensaje instanceof HTMLElement) {
      mensaje.textContent = "El monto o el receptor no coinciden. No se sumó al rubro.";
    }
    if (aclaracion) aclaracion.textContent = TEXTOS.aclaracion;
    if (cartas instanceof HTMLElement) cartas.hidden = true;
  } else if (op.estado === "reembolsada") {
    if (titulo) titulo.textContent = "Aportación reembolsada";
    if (mensaje instanceof HTMLElement) {
      mensaje.textContent = "El reembolso de prueba revirtió el saldo del rubro una sola vez.";
    }
    if (aclaracion) aclaracion.textContent = TEXTOS.aclaracion;
    if (cartas instanceof HTMLElement) cartas.hidden = true;
    if (reembolso instanceof HTMLElement) reembolso.hidden = true;
  }
  ocultarMensajeSiDuplicaTitulo();
  aterrizarEnPaso("resultado");
  guardarSeleccion({ ordenId: op.id, estadoOp: op.estado, paso: "resultado" });
}

async function consultarOrden(ordenId, avisar) {
  const { cuerpo } = await apiGet(ordenId);
  if (cuerpo?.operacion) pintarResultado(cuerpo);
  else if (avisar) textoEstado(document.querySelector("[data-estado-paypal]"), "No hay una operación previa para consultar.");
  aplicarRubros(cuerpo);
  pintarCartas(cuerpo?.cartas);
}

function pintarCartas(cartas) {
  if (!cartas) return;
  const panel = document.querySelector("[data-cartas-panel-estado]");
  const vista = document.querySelector("[data-cartas-vista]");
  const partes = [
    `Paso ${cartas.paso || 0}.`,
    cartas.apoyoIntacto ? "El apoyo permanece intacto." : "",
    cartas.permisoDonante ? `Permiso del donante: ${cartas.permisoDonante}.` : "Permiso del donante: sin registrar.",
    cartas.bloqueo ? BLOQUEOS[cartas.bloqueo] || cartas.bloqueo : "",
    cartas.entregada ? "Vista privada de ejemplo disponible." : "",
    cartas.soloAgradecimiento ? "Solo agradecimiento institucional." : "",
  ].filter(Boolean);
  textoEstado(panel, partes.join(" "));
  if (vista instanceof HTMLElement) vista.hidden = !cartas.entregada;
}

async function revisar() {
  const estado = document.querySelector("[data-estado-seleccion]");
  const elegido = document.querySelector('input[name="rubro"]:checked');
  const montoCampo = document.querySelector("[data-monto]");
  const monto = montoDe(montoCampo instanceof HTMLInputElement ? montoCampo.value : "");
  if (!(elegido instanceof HTMLInputElement)) {
    textoEstado(estado, "Elija un destino para continuar.");
    return;
  }
  if (monto == null) {
    textoEstado(estado, "Indique un monto mayor que cero, con hasta dos decimales.");
    return;
  }
  const { cuerpo } = await apiGet();
  aplicarRubros(cuerpo);
  if (cuerpo?.rubros?.[elegido.value]?.cubierto) {
    textoEstado(estado, "Este destino está cubierto. Elija otro de forma voluntaria. No se reasignan fondos.");
    return;
  }
  guardarSeleccion({ rubro: elegido.value, monto: String(monto), paso: "revision" });
  llenarRevision();
  mostrarPaso("revision");
}

async function continuarPaypal() {
  const sel = leerSeleccion();
  if (sel.ordenId && sel.estadoOp === "en_revision") {
    await consultarOrden(sel.ordenId, true);
    return;
  }
  mostrarPaso("paypal");
}

async function resolver(resultado) {
  if (ocupado) return;
  ocupado = true;
  const estado = document.querySelector("[data-estado-paypal]");
  try {
    const sel = leerSeleccion();
    if (sel.ordenId && sel.estadoOp === "en_revision") {
      await consultarOrden(sel.ordenId, true);
      return;
    }
    let ordenId = sel.ordenId;
    if (!ordenId || sel.estadoOp === "cancelada" || sel.estadoOp === "rechazada" || sel.estadoOp === "discrepancia") {
      const crear = await apiPost({
        accion: "crear_orden",
        rubro: sel.rubro,
        montoMxn: Number(sel.monto),
        idempotencyKey: claveIdempotente("crear"),
      });
      if (crear.respuesta.status === 409) {
        textoEstado(estado, crear.cuerpo?.mensaje || "Este destino está cubierto.");
        mostrarPaso("seleccion");
        aplicarRubros(crear.cuerpo);
        return;
      }
      if (!crear.respuesta.ok) {
        textoEstado(estado, crear.cuerpo?.mensaje || "No pudimos crear la orden de prueba.");
        return;
      }
      ordenId = crear.cuerpo.operacion.id;
      guardarSeleccion({ ordenId, estadoOp: "creada" });
    }
    const resolverIk = claveIdempotente(`resolver_${resultado}`);
    const hecho = await apiPost({
      accion: "resolver_orden",
      ordenId,
      idempotencyKey: resolverIk,
      resultado,
    });
    if (hecho.respuesta.status === 422) {
      pintarResultado({ operacion: hecho.cuerpo.operacion });
      aplicarRubros(hecho.cuerpo);
      return;
    }
    if (!hecho.respuesta.ok) {
      textoEstado(estado, hecho.cuerpo?.mensaje || "No pudimos resolver la prueba.");
      return;
    }
    pintarResultado(hecho.cuerpo);
    aplicarRubros(hecho.cuerpo);
    pintarCartas(hecho.cuerpo.cartas);
  } finally {
    ocupado = false;
  }
}

async function simularWebhook(duplicar) {
  const sel = leerSeleccion();
  if (!sel.ordenId) return;
  if (!duplicar || !ultimoEventoWebhook) {
    ultimoEventoWebhook = `WH-UI-${Date.now().toString(36)}`;
  }
  const hecho = await apiPost({
    accion: "simular_webhook",
    ordenId: sel.ordenId,
    event_id: ultimoEventoWebhook,
    event_type: "PAYMENT.CAPTURE.COMPLETED",
  });
  if (hecho.cuerpo?.operacion) pintarResultado(hecho.cuerpo);
  aplicarRubros(hecho.cuerpo);
}

function iniciarLuzMar() {
  const caja = document.querySelector("[data-luzmar]");
  if (!(caja instanceof HTMLElement)) return;
  const panel = caja.querySelector("[data-luzmar-panel]");
  const abrir = caja.querySelector("[data-luzmar-abrir]");
  const cerrar = caja.querySelector("[data-luzmar-cerrar]");
  const respuesta = caja.querySelector("[data-luzmar-respuesta]");

  const setAbierto = (abierto) => {
    if (panel instanceof HTMLElement) panel.hidden = !abierto;
    if (abrir instanceof HTMLElement) abrir.setAttribute("aria-expanded", abierto ? "true" : "false");
    caja.classList.toggle("don-luzmar--abierto", abierto);
  };

  abrir?.addEventListener("click", () => setAbierto(true));
  cerrar?.addEventListener("click", () => {
    setAbierto(false);
    if (abrir instanceof HTMLElement) abrir.focus();
  });
  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape" && caja.classList.contains("don-luzmar--abierto")) {
      setAbierto(false);
      if (abrir instanceof HTMLElement) abrir.focus();
    }
  });
  caja.querySelectorAll("[data-luzmar-tema]").forEach((boton) => {
    boton.addEventListener("click", () => {
      const tema = boton.getAttribute("data-luzmar-tema") || "";
      textoEstado(respuesta, LUZMAR[tema] || "");
    });
  });

  const colapsarSiCampo = (evento) => {
    const destino = evento.target;
    if (!(destino instanceof HTMLElement)) return;
    if (!destino.matches("input, textarea, select")) return;
    if (window.matchMedia("(max-width: 767px)").matches) setAbierto(false);
  };
  document.addEventListener("focusin", colapsarSiCampo);
}

function iniciar() {
  const caja = raiz();
  if (!caja) return;

  caja.querySelectorAll('input[name="rubro"]').forEach((nodo) => {
    nodo.addEventListener("change", () => {
      if (nodo instanceof HTMLInputElement && nodo.checked) guardarSeleccion({ rubro: nodo.value });
    });
  });
  const monto = caja.querySelector("[data-monto]");
  monto?.addEventListener("input", () => {
    if (monto instanceof HTMLInputElement) guardarSeleccion({ monto: monto.value });
  });
  monto?.addEventListener("focus", () => guardarSeleccion({ monto: monto instanceof HTMLInputElement ? monto.value : "" }));

  caja.querySelector("[data-revisar]")?.addEventListener("click", () => revisar());
  caja.querySelectorAll("[data-volver]").forEach((boton) => {
    boton.addEventListener("click", () => mostrarPaso("seleccion"));
  });
  caja.querySelector("[data-cancelar-revision]")?.addEventListener("click", () => mostrarPaso("seleccion"));
  caja.querySelector("[data-continuar-paypal]")?.addEventListener("click", () => continuarPaypal());
  caja.querySelector("[data-continuar-sandbox]")?.addEventListener("click", () => continuarSandbox());
  caja.querySelectorAll("[data-resultado]").forEach((boton) => {
    boton.addEventListener("click", () => resolver(boton.getAttribute("data-resultado") || "exito"));
  });
  caja.querySelector("[data-consultar-orden]")?.addEventListener("click", () => {
    const sel = leerSeleccion();
    if (sel.ordenId) consultarOrden(sel.ordenId, true);
  });
  caja.querySelector("[data-reembolsar]")?.addEventListener("click", async () => {
    const sel = leerSeleccion();
    if (!sel.ordenId) return;
    const hecho = await apiPost({
      accion: "reembolsar",
      ordenId: sel.ordenId,
      idempotencyKey: claveIdempotente("reembolso"),
    });
    if (hecho.cuerpo?.operacion) pintarResultado(hecho.cuerpo);
    aplicarRubros(hecho.cuerpo);
  });
  caja.querySelector("[data-webhook-tardio]")?.addEventListener("click", () => simularWebhook(false));
  caja.querySelector("[data-webhook-duplicado]")?.addEventListener("click", () => simularWebhook(true));
  caja.querySelector("[data-volver-inicio]")?.addEventListener("click", () => {
    guardarSeleccion({
      paso: "seleccion",
      ordenId: "",
      estadoOp: "",
      ik_crear: "",
      ik_resolver_exito: "",
      ik_resolver_cancelar: "",
      ik_resolver_rechazar: "",
      ik_resolver_en_revision: "",
      ik_resolver_monto_incorrecto: "",
      ik_resolver_receptor_incorrecto: "",
      ik_reembolso: "",
    });
    mostrarPaso("seleccion");
  });

  caja.querySelector("[data-cartas-guardar]")?.addEventListener("click", async () => {
    const sel = leerSeleccion();
    const casilla = caja.querySelector("[data-cartas-casilla]");
    if (!sel.ordenId) return;
    const permiso = casilla instanceof HTMLInputElement && casilla.checked ? "aceptar" : "omitir";
    const hecho = await apiPost({ accion: "cartas_donante", permiso, ordenId: sel.ordenId });
    textoEstado(
      caja.querySelector("[data-cartas-donante-estado]"),
      permiso === "aceptar" ? "Preferencia guardada. La aportación no cambia." : "Preferencia omitida. La aportación no cambia.",
    );
    pintarCartas(hecho.cuerpo?.cartas);
  });
  caja.querySelector("[data-cartas-omitir]")?.addEventListener("click", async () => {
    const sel = leerSeleccion();
    const casilla = caja.querySelector("[data-cartas-casilla]");
    if (casilla instanceof HTMLInputElement) casilla.checked = false;
    if (!sel.ordenId) return;
    const hecho = await apiPost({ accion: "cartas_donante", permiso: "omitir", ordenId: sel.ordenId });
    textoEstado(caja.querySelector("[data-cartas-donante-estado]"), "Omitió Cartas del patio. La aportación no cambia.");
    pintarCartas(hecho.cuerpo?.cartas);
  });
  caja.querySelector("[data-cartas-retirar]")?.addEventListener("click", async () => {
    const sel = leerSeleccion();
    const casilla = caja.querySelector("[data-cartas-casilla]");
    if (casilla instanceof HTMLInputElement) casilla.checked = false;
    if (!sel.ordenId) return;
    const hecho = await apiPost({ accion: "cartas_donante", permiso: "retirar", ordenId: sel.ordenId });
    textoEstado(caja.querySelector("[data-cartas-donante-estado]"), "Retiró su permiso. La aportación y el apoyo no cambian.");
    pintarCartas(hecho.cuerpo?.cartas);
  });

  caja.querySelectorAll("[data-cartas-paso]").forEach((boton) => {
    boton.addEventListener("click", async () => {
      const paso = Number(boton.getAttribute("data-cartas-paso"));
      const escenario = boton.getAttribute("data-cartas-escenario") || "";
      const hecho = await apiPost({ accion: "cartas_paso", paso, escenario });
      pintarCartas(hecho.cuerpo?.cartas);
      if (!hecho.respuesta.ok && hecho.cuerpo?.codigo) {
        textoEstado(caja.querySelector("[data-cartas-panel-estado]"), BLOQUEOS[hecho.cuerpo.codigo] || hecho.cuerpo.codigo);
      }
    });
  });

  caja.querySelectorAll("[data-cubrir]").forEach((boton) => {
    boton.addEventListener("click", async () => {
      const rubro = boton.getAttribute("data-cubrir");
      const hecho = await apiPost({ accion: "alternar_rubro_cubierto", rubro });
      aplicarRubros(hecho.cuerpo);
    });
  });
  caja.querySelector("[data-reiniciar]")?.addEventListener("click", async () => {
    const hecho = await apiPost({ accion: "reiniciar_demo" });
    sessionStorage.removeItem(CLAVE);
    tokenEstado = hecho.respuesta.headers.get("X-Donaciones-Estado") || tokenEstado;
    aplicarRubros(hecho.cuerpo);
    mostrarPaso("seleccion");
    const casilla = caja.querySelector("[data-cartas-casilla]");
    if (casilla instanceof HTMLInputElement) casilla.checked = false;
    textoEstado(caja.querySelector("[data-estado-seleccion]"), "Demostración reiniciada.");
  });

  iniciarLuzMar();
  apiGet().then(async ({ respuesta, cuerpo }) => {
    if (!respuesta.ok) {
      avisoServidor(cuerpo?.mensaje);
      return;
    }
    aplicarModo(cuerpo);
    aplicarRubros(cuerpo);
    const volvio = modoServidor === "sandbox" ? await regresarDePayPal() : false;
    if (!volvio) restaurarSeleccion();
    pintarCartas(cuerpo?.cartas);
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
else iniciar();
