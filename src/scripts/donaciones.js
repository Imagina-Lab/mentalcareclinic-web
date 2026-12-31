/**
 * Cliente del prototipo privado /donaciones.
 * Solo llama a /api/donaciones y, en la demostración, a /api/donaciones-webhook.
 * No usa /api/chat ni destinos externos.
 */

const CLAVE = "mcc_donaciones_seleccion";
const ORIGEN_PAYPAL_SANDBOX = "https://www.sandbox.paypal.com";
let modoServidor = "";
let noDisponible = false;
const AVISO_NO_DISPONIBLE =
  "Las donaciones no están disponibles en este momento. Por favor, intente de nuevo más tarde.";
const ROTULO_SANDBOX = "Sandbox · Sin cargos reales";
const SALDO_NO_DISPONIBLE = "Saldo no disponible";
const PROTOTIPO_SIMULADO =
  "En este prototipo privado identificado como «Pruebas de PayPal · Sin cargos reales», las pruebas se realizan en simulación local con datos ficticios; no se generan cargos reales ni se recopilan datos personales reales.";
const PROTOTIPO_SANDBOX = "Esta es una prueba en PayPal Sandbox: no se hará ningún cargo real.";
let modoConfirmado = false;
let enviando = false;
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

function huellaOrden(sel = leerSeleccion()) {
  return `${sel.rubro || ""}|${sel.monto || ""}`;
}

function descartarOrden() {
  guardarSeleccion({
    ordenId: "",
    estadoOp: "",
    ik_crear: "",
    ik_crear_huella: "",
  });
}

function claveIdempotente(prefijo) {
  const sel = leerSeleccion();
  const campo = `ik_${prefijo}`;
  const huella = prefijo === "crear" ? huellaOrden(sel) : "";
  if (
    typeof sel[campo] === "string" &&
    sel[campo].length >= 8 &&
    (prefijo !== "crear" || sel.ik_crear_huella === huella)
  ) {
    return sel[campo];
  }
  const valor = `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  guardarSeleccion(prefijo === "crear" ? { [campo]: valor, ik_crear_huella: huella } : { [campo]: valor });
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

function tiempoLimite() {
  const prueba = Number(globalThis.__donacionesTimeoutMs);
  return Number.isFinite(prueba) && prueba > 0 ? prueba : 10000;
}

async function pedir(url, opciones = {}) {
  const headers = { ...(opciones.headers || {}) };
  if (tokenEstado) headers["X-Donaciones-Estado"] = tokenEstado;
  try {
    const respuesta = await fetch(url, {
      credentials: "same-origin",
      ...opciones,
      headers,
      signal: AbortSignal.timeout(tiempoLimite()),
    });
    const nuevo = respuesta.headers.get("X-Donaciones-Estado");
    if (nuevo) tokenEstado = nuevo;
    let cuerpo = null;
    try {
      cuerpo = await respuesta.json();
    } catch {
      cuerpo = null;
    }
    return { respuesta, cuerpo, red: false };
  } catch {
    return { respuesta: { ok: false, status: 0, headers: new Headers() }, cuerpo: null, red: true };
  }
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
  if (nombre === "revision") return document.querySelector(".don-revision h1, .don-revision h2");
  if (nombre === "paypal") return document.querySelector(".don-paypal h1, .don-paypal h2");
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

function aterrizarEnPaso(nombre, opciones = {}) {
  const html = document.documentElement;
  html.classList.add("aterrizando");
  window.scrollTo({ top: 0, behavior: "instant" });
  if (opciones.enfocar !== false) enfocarTituloPaso(nombre);
  const turno = ++turnoScrollPaso;
  const enfocar = opciones.enfocar !== false;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (turno !== turnoScrollPaso) return;
      window.scrollTo({ top: 0, behavior: "instant" });
      if (enfocar) enfocarTituloPaso(nombre);
      html.classList.remove("aterrizando");
    });
  });
}

function fijarEncabezado(nodo, nivel) {
  if (!(nodo instanceof HTMLElement) || nodo.tagName === nivel) return nodo;
  const nuevo = document.createElement(nivel.toLowerCase());
  for (const attr of nodo.attributes) nuevo.setAttribute(attr.name, attr.value);
  nuevo.textContent = nodo.textContent;
  nodo.replaceWith(nuevo);
  return nuevo;
}

function sincronizarH1(nombre) {
  const portada = document.querySelector(".don-portada h1, .don-portada h2");
  const revision = document.querySelector(".don-revision h1, .don-revision h2");
  const paypal = document.querySelector(".don-paypal h1, .don-paypal h2");
  const resultado = document.querySelector("[data-resultado-titulo]");
  fijarEncabezado(portada, nombre === "seleccion" ? "H1" : "H2");
  fijarEncabezado(revision, nombre === "revision" ? "H1" : "H2");
  fijarEncabezado(paypal, nombre === "paypal" ? "H1" : "H2");
  fijarEncabezado(resultado, nombre === "resultado" ? "H1" : "H2");
  const bloqueA = document.querySelector("#bloque-a-titulo");
  const bloqueB = document.querySelector("#bloque-b-titulo");
  fijarEncabezado(bloqueA, nombre === "revision" ? "H2" : "H3");
  fijarEncabezado(bloqueB, nombre === "paypal" ? "H2" : "H3");
}

function mostrarPaso(nombre, opciones = {}) {
  const caja = raiz();
  if (!caja) return;
  if (noDisponible && nombre !== "seleccion" && nombre !== "paypal") nombre = "seleccion";
  sincronizarH1(nombre);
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

function urlAprobacionSegura(valor) {
  try {
    const url = new URL(String(valor ?? ""));
    return url.origin === ORIGEN_PAYPAL_SANDBOX ? url.href : "";
  } catch {
    return "";
  }
}

function mostrarAviso(visible) {
  const nodo = document.querySelector("[data-aviso-donaciones]");
  if (!(nodo instanceof HTMLElement)) return;
  nodo.hidden = !visible;
  if (visible) nodo.textContent = AVISO_NO_DISPONIBLE;
}

function llevarAlAviso() {
  const nodo = document.querySelector("[data-aviso-donaciones]");
  if (!(nodo instanceof HTMLElement)) return;
  mostrarAviso(true);
  if (!nodo.hasAttribute("tabindex")) nodo.setAttribute("tabindex", "-1");
  const html = document.documentElement;
  html.classList.add("aterrizando");
  window.scrollTo({ top: 0, behavior: "instant" });
  nodo.focus({ preventScroll: true });
  const turno = ++turnoScrollPaso;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (turno !== turnoScrollPaso) return;
      window.scrollTo({ top: 0, behavior: "instant" });
      nodo.focus({ preventScroll: true });
      html.classList.remove("aterrizando");
    });
  });
}

function avisoServidor() {
  llevarAlAviso();
}

function avisoNoDisponibleVisible() {
  llevarAlAviso();
}

function llevarAlReintento() {
  const aviso = document.querySelector("[data-aviso-donaciones]");
  const boton = document.querySelector("[data-reintentar-captura]");
  llevarAlAviso();
  if (boton instanceof HTMLElement) {
    boton.hidden = false;
    boton.focus({ preventScroll: true });
  }
  if (aviso instanceof HTMLElement && boton instanceof HTMLElement) {
    const cajaAviso = aviso.getBoundingClientRect();
    const cajaBoton = boton.getBoundingClientRect();
    if (cajaAviso.top < 0 || cajaBoton.bottom > window.innerHeight) {
      boton.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }
}

async function conEnvio(boton, tarea) {
  if (enviando) return;
  enviando = true;
  const control = boton instanceof HTMLButtonElement ? boton : null;
  if (control) {
    control.disabled = true;
    control.setAttribute("aria-busy", "true");
  }
  try {
    await tarea();
  } finally {
    enviando = false;
    if (control) {
      control.disabled = false;
      control.removeAttribute("aria-busy");
    }
  }
}

function marcarNoDisponible() {
  noDisponible = true;
  modoServidor = "sandbox";
  document.querySelectorAll("[data-distintivo]").forEach((nodo) => {
    nodo.textContent = ROTULO_SANDBOX;
  });
  document.querySelectorAll("[data-simulacion]").forEach((nodo) => {
    if (nodo instanceof HTMLElement) nodo.hidden = true;
  });
  const continuarSandboxBoton = document.querySelector("[data-continuar-sandbox]");
  if (continuarSandboxBoton instanceof HTMLElement) continuarSandboxBoton.hidden = true;
  document.querySelectorAll("[data-rubro-estado]").forEach((nodo) => {
    nodo.textContent = SALDO_NO_DISPONIBLE;
  });
  const revisar = document.querySelector("[data-revisar]");
  if (revisar instanceof HTMLElement) revisar.hidden = true;
  const continuar = document.querySelector("[data-continuar-paypal]");
  if (continuar instanceof HTMLElement) continuar.hidden = true;
  const cancelar = document.querySelector("[data-cancelar-revision]");
  if (cancelar instanceof HTMLElement) cancelar.hidden = true;
  pintarPrototipo(true);
  llevarAlAviso();
}

function pintarPrototipo(sandbox) {
  const prototipo = document.querySelector("[data-prototipo]");
  if (!(prototipo instanceof HTMLElement)) return;
  prototipo.textContent = sandbox ? PROTOTIPO_SANDBOX : PROTOTIPO_SIMULADO;
}

function aplicarModo(cuerpo) {
  noDisponible = false;
  modoConfirmado = true;
  modoServidor = cuerpo?.modo === "sandbox" ? "sandbox" : "simulado";
  pintarRotulo(cuerpo);
  const sandbox = modoServidor === "sandbox";
  document.querySelectorAll("[data-simulacion]").forEach((nodo) => {
    if (nodo instanceof HTMLElement) nodo.hidden = modoServidor !== "simulado";
  });
  const continuar = document.querySelector("[data-continuar-sandbox]");
  if (continuar instanceof HTMLElement) continuar.hidden = !sandbox;
  const revisar = document.querySelector("[data-revisar]");
  if (revisar instanceof HTMLElement) revisar.hidden = false;
  const avance = document.querySelector("[data-continuar-paypal]");
  if (avance instanceof HTMLElement) avance.hidden = false;
  const cancelar = document.querySelector("[data-cancelar-revision]");
  if (cancelar instanceof HTMLElement) cancelar.hidden = false;
  const reintento = document.querySelector("[data-reintentar-captura]");
  if (reintento instanceof HTMLElement) reintento.hidden = true;
  mostrarAviso(false);
  pintarPrototipo(sandbox);
}

async function volverASeleccion() {
  if (noDisponible && modoConfirmado) {
    const consulta = await apiGet();
    if (!consulta.red && consulta.respuesta.ok && (consulta.cuerpo?.modo === "sandbox" || consulta.cuerpo?.modo === "simulado")) {
      aplicarModo(consulta.cuerpo);
      aplicarRubros(consulta.cuerpo);
      descartarOrden();
    } else {
      marcarNoDisponible();
    }
  }
  mostrarPaso("seleccion");
}

async function continuarSandbox() {
  if (ocupado) return;
  ocupado = true;
  try {
    const sel = leerSeleccion();
    const crear = await apiPost({
      accion: "crear_orden",
      rubro: sel.rubro,
      montoMxn: Number(sel.monto),
      idempotencyKey: claveIdempotente("crear"),
    });
    pintarRotulo(crear.cuerpo);
    if (crear.red || crear.respuesta.status === 503) {
      marcarNoDisponible();
      avisoNoDisponibleVisible();
      return;
    }
    if (crear.respuesta.status === 409) {
      descartarOrden();
      claveIdempotente("crear");
      avisoServidor();
      return;
    }
    if (!crear.respuesta.ok) {
      avisoServidor();
      return;
    }
    const destino = urlAprobacionSegura(crear.cuerpo?.urlAprobacion);
    if (!destino) {
      descartarOrden();
      avisoServidor();
      return;
    }
    if (crear.cuerpo?.operacion?.id) {
      guardarSeleccion({
        ordenId: crear.cuerpo.operacion.id,
        estadoOp: crear.cuerpo.operacion.estado || "creada",
        paso: "paypal",
        rubro: sel.rubro,
        monto: String(sel.monto),
        montoMxn: Number(sel.monto),
      });
    }
    window.location.assign(destino);
  } finally {
    ocupado = false;
  }
}

function montoGuardado(sel) {
  const monto = Number(sel.montoMxn ?? sel.monto);
  return Number.isFinite(monto) && monto > 0 ? monto : null;
}

function recuperarServicio() {
  noDisponible = false;
  const revisar = document.querySelector("[data-revisar]");
  if (revisar instanceof HTMLElement) revisar.hidden = false;
  const avance = document.querySelector("[data-continuar-paypal]");
  if (avance instanceof HTMLElement) avance.hidden = false;
  const cancelar = document.querySelector("[data-cancelar-revision]");
  if (cancelar instanceof HTMLElement) cancelar.hidden = false;
  const reintento = document.querySelector("[data-reintentar-captura]");
  if (reintento instanceof HTMLElement) reintento.hidden = true;
  mostrarAviso(false);
}

function mostrarResultadoServidor(cuerpo) {
  recuperarServicio();
  window.history.replaceState({}, "", "/donaciones");
  pintarRotulo(cuerpo);
  if (!cuerpo?.operacion) return false;
  pintarResultado(cuerpo);
  aplicarRubros(cuerpo);
  pintarCartas(cuerpo?.cartas);
  return true;
}

function prepararReintentoCaptura() {
  mostrarPaso("paypal", { enfocar: false });
  const sandbox = document.querySelector("[data-continuar-sandbox]");
  if (sandbox instanceof HTMLElement) sandbox.hidden = true;
  llevarAlReintento();
}

async function consultarRetorno(token) {
  const consulta = await apiGet(token);
  if (consulta.red || consulta.respuesta.status === 503) {
    marcarNoDisponible();
    avisoNoDisponibleVisible();
    return true;
  }
  if (!consulta.respuesta.ok || !consulta.cuerpo?.operacion) {
    avisoServidor();
    mostrarPaso("paypal");
    return true;
  }
  const operacion = consulta.cuerpo.operacion;
  if (operacion.estado === "creada" || operacion.estado === "aprobada") {
    recuperarServicio();
    mostrarOrdenPendiente(operacion);
    return true;
  }
  mostrarResultadoServidor(consulta.cuerpo);
  return true;
}

async function capturarRetorno() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token") || "";
  const sel = leerSeleccion();
  const monto = montoGuardado(sel);
  if (!token || !sel.rubro || monto == null) return consultarRetorno(token);
  const hecho = await apiPost({
    accion: "capturar_orden",
    ordenId: token,
    rubro: sel.rubro,
    montoMxn: monto,
  });
  if (hecho.red || hecho.respuesta.status === 503) {
    marcarNoDisponible();
    prepararReintentoCaptura();
    return true;
  }
  if (hecho.respuesta.status === 422 && hecho.cuerpo?.operacion) {
    mostrarResultadoServidor(hecho.cuerpo);
    return true;
  }
  if (hecho.respuesta.status === 400 || hecho.respuesta.status === 409) {
    descartarOrden();
    claveIdempotente("crear");
    window.history.replaceState({}, "", "/donaciones");
    avisoServidor();
    mostrarPaso("paypal");
    return true;
  }
  if (!hecho.respuesta.ok) {
    avisoServidor();
    mostrarPaso("paypal");
    return true;
  }
  if (mostrarResultadoServidor(hecho.cuerpo)) return true;
  avisoServidor();
  mostrarPaso("paypal");
  return true;
}

async function regresarDePayPal() {
  const params = new URLSearchParams(window.location.search);
  const paypal = params.get("paypal");
  const token = params.get("token") || "";
  if (paypal !== "retorno" && paypal !== "cancelado") return false;
  if (!token) {
    avisoServidor();
    mostrarPaso("paypal");
    return true;
  }
  if (paypal === "retorno") return capturarRetorno();
  const hecho = await apiPost({ accion: "cancelar_orden", ordenId: token });
  if (hecho.red || hecho.respuesta.status === 503) {
    marcarNoDisponible();
    avisoNoDisponibleVisible();
    mostrarPaso("paypal", { enfocar: false });
    return true;
  }
  if (hecho.respuesta.status === 400 || hecho.respuesta.status === 409) {
    descartarOrden();
    claveIdempotente("crear");
    window.history.replaceState({}, "", "/donaciones");
    avisoServidor();
    mostrarPaso("paypal");
    return true;
  }
  if (!hecho.respuesta.ok) {
    avisoServidor();
    mostrarPaso("paypal");
    return true;
  }
  if (mostrarResultadoServidor(hecho.cuerpo)) return true;
  avisoServidor();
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
    if (tardio instanceof HTMLElement) tardio.hidden = modoServidor !== "simulado";
    if (duplicado instanceof HTMLElement) duplicado.hidden = modoServidor !== "simulado";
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
  const final = ["confirmada", "cancelada", "rechazada", "discrepancia", "reembolsada"].includes(op.estado);
  guardarSeleccion(
    final
      ? { ordenId: op.id, estadoOp: op.estado, paso: "resultado", montoMxn: "", ik_crear: "", ik_crear_huella: "" }
      : { ordenId: op.id, estadoOp: op.estado, paso: "resultado" },
  );
}

function mostrarOrdenPendiente(op) {
  guardarSeleccion({ ordenId: op.id, estadoOp: op.estado || "creada", paso: "paypal", rubro: op.rubro || leerSeleccion().rubro, monto: op.monto != null ? String(op.monto) : leerSeleccion().monto });
  llenarRevision();
  mostrarPaso("paypal");
}

async function consultarOrden(ordenId, avisar) {
  const { respuesta, cuerpo, red } = await apiGet(ordenId);
  if (red || !respuesta.ok) {
    avisoServidor();
    return;
  }
  if (cuerpo?.operacion?.estado === "creada" && modoServidor === "sandbox") {
    mostrarOrdenPendiente(cuerpo.operacion);
  } else if (cuerpo?.operacion) pintarResultado(cuerpo);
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
  if (noDisponible) return;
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
  if (noDisponible) return;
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
      if (nodo instanceof HTMLInputElement && nodo.checked) {
        const previo = leerSeleccion();
        guardarSeleccion({ rubro: nodo.value });
        if (previo.rubro && previo.rubro !== nodo.value) descartarOrden();
      }
    });
  });
  const monto = caja.querySelector("[data-monto]");
  monto?.addEventListener("input", () => {
    if (!(monto instanceof HTMLInputElement)) return;
    const previo = leerSeleccion();
    guardarSeleccion({ monto: monto.value });
    if (previo.monto && previo.monto !== monto.value) descartarOrden();
  });
  monto?.addEventListener("focus", () => guardarSeleccion({ monto: monto instanceof HTMLInputElement ? monto.value : "" }));

  caja.querySelector("[data-revisar]")?.addEventListener("click", (evento) => conEnvio(evento.currentTarget, () => revisar()));
  caja.querySelectorAll("[data-volver]").forEach((boton) => {
    boton.addEventListener("click", (evento) => conEnvio(evento.currentTarget, () => volverASeleccion()));
  });
  caja.querySelector("[data-cancelar-revision]")?.addEventListener("click", () => mostrarPaso("seleccion"));
  caja.querySelector("[data-continuar-paypal]")?.addEventListener("click", (evento) => conEnvio(evento.currentTarget, () => continuarPaypal()));
  caja.querySelector("[data-continuar-sandbox]")?.addEventListener("click", (evento) => conEnvio(evento.currentTarget, () => continuarSandbox()));
  caja.querySelector("[data-reintentar-captura]")?.addEventListener("click", (evento) => conEnvio(evento.currentTarget, () => capturarRetorno()));
  caja.querySelectorAll("[data-resultado]").forEach((boton) => {
    boton.addEventListener("click", (evento) => conEnvio(evento.currentTarget, () => resolver(boton.getAttribute("data-resultado") || "exito")));
  });
  caja.querySelector("[data-consultar-orden]")?.addEventListener("click", (evento) => {
    const sel = leerSeleccion();
    if (sel.ordenId) conEnvio(evento.currentTarget, () => consultarOrden(sel.ordenId, true));
  });
  caja.querySelector("[data-reembolsar]")?.addEventListener("click", (evento) =>
    conEnvio(evento.currentTarget, async () => {
      const sel = leerSeleccion();
      if (!sel.ordenId) return;
      const hecho = await apiPost({
        accion: "reembolsar",
        ordenId: sel.ordenId,
        idempotencyKey: claveIdempotente("reembolso"),
      });
      if (hecho.cuerpo?.operacion) pintarResultado(hecho.cuerpo);
      aplicarRubros(hecho.cuerpo);
    }),
  );
  caja.querySelector("[data-webhook-tardio]")?.addEventListener("click", (evento) => conEnvio(evento.currentTarget, () => simularWebhook(false)));
  caja.querySelector("[data-webhook-duplicado]")?.addEventListener("click", (evento) => conEnvio(evento.currentTarget, () => simularWebhook(true)));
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

  caja.querySelector("[data-cartas-guardar]")?.addEventListener("click", (evento) =>
    conEnvio(evento.currentTarget, async () => {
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
    }),
  );
  caja.querySelector("[data-cartas-omitir]")?.addEventListener("click", (evento) =>
    conEnvio(evento.currentTarget, async () => {
      const sel = leerSeleccion();
      const casilla = caja.querySelector("[data-cartas-casilla]");
      if (casilla instanceof HTMLInputElement) casilla.checked = false;
      if (!sel.ordenId) return;
      const hecho = await apiPost({ accion: "cartas_donante", permiso: "omitir", ordenId: sel.ordenId });
      textoEstado(caja.querySelector("[data-cartas-donante-estado]"), "Omitió Cartas del patio. La aportación no cambia.");
      pintarCartas(hecho.cuerpo?.cartas);
    }),
  );
  caja.querySelector("[data-cartas-retirar]")?.addEventListener("click", (evento) =>
    conEnvio(evento.currentTarget, async () => {
      const sel = leerSeleccion();
      const casilla = caja.querySelector("[data-cartas-casilla]");
      if (casilla instanceof HTMLInputElement) casilla.checked = false;
      if (!sel.ordenId) return;
      const hecho = await apiPost({ accion: "cartas_donante", permiso: "retirar", ordenId: sel.ordenId });
      textoEstado(caja.querySelector("[data-cartas-donante-estado]"), "Retiró su permiso. La aportación y el apoyo no cambian.");
      pintarCartas(hecho.cuerpo?.cartas);
    }),
  );

  caja.querySelectorAll("[data-cartas-paso]").forEach((boton) => {
    boton.addEventListener("click", (evento) =>
      conEnvio(evento.currentTarget, async () => {
        const paso = Number(boton.getAttribute("data-cartas-paso"));
        const escenario = boton.getAttribute("data-cartas-escenario") || "";
        const hecho = await apiPost({ accion: "cartas_paso", paso, escenario });
        pintarCartas(hecho.cuerpo?.cartas);
        if (!hecho.respuesta.ok && hecho.cuerpo?.codigo) {
          textoEstado(caja.querySelector("[data-cartas-panel-estado]"), BLOQUEOS[hecho.cuerpo.codigo] || hecho.cuerpo.codigo);
        }
      }),
    );
  });

  caja.querySelectorAll("[data-cubrir]").forEach((boton) => {
    boton.addEventListener("click", (evento) =>
      conEnvio(evento.currentTarget, async () => {
        const rubro = boton.getAttribute("data-cubrir");
        const hecho = await apiPost({ accion: "alternar_rubro_cubierto", rubro });
        aplicarRubros(hecho.cuerpo);
      }),
    );
  });
  caja.querySelector("[data-reiniciar]")?.addEventListener("click", (evento) =>
    conEnvio(evento.currentTarget, async () => {
      const hecho = await apiPost({ accion: "reiniciar_demo" });
      sessionStorage.removeItem(CLAVE);
      tokenEstado = hecho.respuesta.headers.get("X-Donaciones-Estado") || tokenEstado;
      aplicarRubros(hecho.cuerpo);
      mostrarPaso("seleccion");
      const casilla = caja.querySelector("[data-cartas-casilla]");
      if (casilla instanceof HTMLInputElement) casilla.checked = false;
      textoEstado(caja.querySelector("[data-estado-seleccion]"), "Demostración reiniciada.");
    }),
  );

  iniciarLuzMar();
  const cargar = async () => {
    document.documentElement.classList.add("don-espera");
    try {
      const { respuesta, cuerpo, red } = await apiGet();
      if (red || !respuesta.ok || (cuerpo?.modo !== "sandbox" && cuerpo?.modo !== "simulado")) {
        marcarNoDisponible();
        return;
      }
      aplicarModo(cuerpo);
      aplicarRubros(cuerpo);
      const volvio = modoServidor === "sandbox" ? await regresarDePayPal() : false;
      if (!volvio) restaurarSeleccion();
      pintarCartas(cuerpo?.cartas);
    } finally {
      document.documentElement.classList.remove("don-espera");
    }
  };
  cargar();
  window.addEventListener("pageshow", (evento) => {
    if (evento.persisted) cargar();
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
else iniciar();
