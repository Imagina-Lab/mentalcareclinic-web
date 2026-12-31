import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { chromeEjecutable } from "./servir.mjs";

const puerto = 8795;
const origen = `http://127.0.0.1:${puerto}`;
const aviso = "Las donaciones no están disponibles en este momento. Por favor, intente de nuevo más tarde.";
const rotuloSandbox = "Sandbox · Sin cargos reales";
const fallas = [];

function fallar(mensaje) {
  fallas.push(mensaje);
}

const tipos = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".webp", "image/webp"],
  [".woff2", "font/woff2"],
]);

const rubros = {
  valoraciones: { saldo: 2000, meta: 5000, cubierto: false },
  tratamientos: { saldo: 3500, meta: 8000, cubierto: false },
  estancia_residencial: { saldo: 4500, meta: 10000, cubierto: false },
  donde_mas_se_necesite: { saldo: 1500, meta: 10000, cubierto: false },
};

function json(res, estado, cuerpo) {
  res.writeHead(estado, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(cuerpo));
}

async function archivoDe(ruta) {
  const limpia = ruta === "/" ? "/index.html" : ruta;
  for (const candidato of [path.join("dist", limpia), path.join("dist", limpia, "index.html"), path.join("dist", `${limpia}.html`)]) {
    try {
      if ((await stat(candidato)).isFile()) return candidato;
    } catch {
      /* siguiente */
    }
  }
  return null;
}

function crearMock(opciones = {}) {
  const ordenes = new Map();
  const claves = new Map();
  const pedidos = [];
  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", origen);
    if (url.pathname === "/api/donaciones") {
      if (opciones.demoraMs) await new Promise((resolve) => setTimeout(resolve, opciones.demoraMs));
      if (opciones.bloqueado) {
        json(res, 503, { tipo: "error", codigo: "sandbox_no_configurado", mensaje: "PayPal Sandbox no está configurado." });
        return;
      }
      if (req.method === "GET") {
        const ordenId = url.searchParams.get("ordenId");
        const operacion = ordenId ? ordenes.get(ordenId) ?? null : undefined;
        const simulado = opciones.modo === "simulado";
        json(res, 200, {
          modo: simulado ? "simulado" : "sandbox",
          rotulo: simulado ? "Pruebas de PayPal · Sin cargos reales" : rotuloSandbox,
          rubros,
          cartas: null,
          ...(ordenId ? { operacion } : {}),
        });
        return;
      }
      const trozos = [];
      for await (const trozo of req) trozos.push(trozo);
      const cuerpo = JSON.parse(Buffer.concat(trozos).toString("utf8") || "{}");
      pedidos.push(cuerpo);
      if (cuerpo.accion === "crear_orden") {
        const previa = claves.get(`${cuerpo.idempotencyKey}|${cuerpo.rubro}|${cuerpo.montoMxn}`);
        if (previa) {
          json(res, 200, {
            modo: "sandbox",
            rotulo: rotuloSandbox,
            rubros,
            operacion: ordenes.get(previa.id),
            urlAprobacion: `https://www.sandbox.paypal.com/checkoutnow?token=${previa.id}`,
          });
          return;
        }
        const id = `ORDEN${ordenes.size + 1}`;
        const operacion = { id, rubro: cuerpo.rubro, monto: cuerpo.montoMxn, estado: "creada", folio: null };
        if (opciones.modo === "simulado") {
          ordenes.set(id, operacion);
          json(res, 200, { modo: "simulado", rotulo: "Pruebas de PayPal · Sin cargos reales", rubros, operacion });
          return;
        }
        ordenes.set(id, operacion);
        claves.set(`${cuerpo.idempotencyKey}|${cuerpo.rubro}|${cuerpo.montoMxn}`, { id, rubro: cuerpo.rubro, monto: cuerpo.montoMxn });
        if (opciones.perderRespuesta) {
          res.destroy();
          return;
        }
        json(res, 200, {
          modo: "sandbox",
          rotulo: rotuloSandbox,
          rubros,
          operacion,
          urlAprobacion:
            opciones.urlAjena && ordenes.size === 1
              ? "https://www.paypal.com/checkoutnow?token=AJENA"
              : `https://www.sandbox.paypal.com/checkoutnow?token=${id}`,
        });
        return;
      }
      if (cuerpo.accion === "capturar_orden") {
        if (opciones.discrepancia) {
          const orden = ordenes.get(cuerpo.ordenId);
          if (orden) {
            orden.estado = "discrepancia";
            orden.folio = null;
          }
          json(res, 422, {
            tipo: "error",
            codigo: "discrepancia",
            modo: "sandbox",
            rotulo: rotuloSandbox,
            operacion: orden ?? null,
            rubros,
          });
          return;
        }
        const orden = ordenes.get(cuerpo.ordenId);
        if (!cuerpo.rubro || cuerpo.montoMxn == null) {
          json(res, 400, { tipo: "error", codigo: "solicitud_invalida", mensaje: "No pudimos leer la solicitud." });
          return;
        }
        if (!orden) {
          json(res, 400, { tipo: "error", codigo: "solicitud_invalida", mensaje: "No pudimos leer la solicitud." });
          return;
        }
        if (cuerpo.rubro !== orden.rubro || Number(cuerpo.montoMxn) !== Number(orden.monto)) {
          json(res, 409, { tipo: "error", codigo: "orden_no_coincide", mensaje: "La orden no coincide con el monto o el destino." });
          return;
        }
        orden.estado = opciones.estadoCaptura || "confirmada";
        orden.folio = orden.estado === "confirmada" ? "DEMO-20261231-QA01" : null;
        json(res, 200, { modo: "sandbox", rotulo: rotuloSandbox, rubros, operacion: orden });
        return;
      }
      if (cuerpo.accion === "resolver_orden") {
        const orden = ordenes.get(cuerpo.ordenId);
        if (!orden) {
          json(res, 400, { tipo: "error", mensaje: "No pudimos leer la solicitud." });
          return;
        }
        orden.estado = "confirmada";
        orden.folio = "DEMO-20261231-QA01";
        json(res, 200, { modo: "simulado", rotulo: "Pruebas de PayPal · Sin cargos reales", rubros, operacion: orden });
        return;
      }
      if (cuerpo.accion === "cartas_donante") {
        json(res, 200, { modo: "simulado", rotulo: "Pruebas de PayPal · Sin cargos reales", rubros, cartas: { permisoDonante: cuerpo.permiso } });
        return;
      }
      json(res, 400, { tipo: "error", mensaje: "No pudimos leer la solicitud." });
      return;
    }
    const archivo = await archivoDe(url.pathname);
    if (!archivo) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": tipos.get(path.extname(archivo)) || "application/octet-stream" });
    res.end(await readFile(archivo));
  });
  servidor.pedidos = pedidos;
  servidor.ordenes = ordenes;
  return servidor;
}

async function abrir(navegador, servidor, vista) {
  await new Promise((resolve) => servidor.listen(puerto, "127.0.0.1", resolve));
  const contexto = await navegador.newContext({ viewport: vista });
  const pagina = await contexto.newPage();
  const errores = [];
  pagina.on("pageerror", (error) => errores.push(String(error)));
  return { contexto, pagina, errores };
}

async function cerrar(contexto, servidor) {
  await contexto.close();
  await new Promise((resolve) => servidor.close(resolve));
}

async function avisoEnPantalla(pagina, etiqueta) {
  const nodo = pagina.locator("[data-aviso-donaciones]");
  if ((await nodo.count()) === 0 || !(await nodo.isVisible())) {
    fallar(`${etiqueta}: no hay un aviso de no disponible`);
    return;
  }
  const caja = await nodo.boundingBox();
  const alto = pagina.viewportSize()?.height ?? 0;
  if (!caja || caja.y < 0 || caja.y + caja.height > alto) fallar(`${etiqueta}: el aviso no está en la primera pantalla`);
  const texto = await nodo.innerText();
  if (!texto.includes(aviso)) fallar(`${etiqueta}: aviso «${texto}»`);
  const rol = await nodo.getAttribute("role");
  if (rol !== "status") fallar(`${etiqueta}: el aviso no tiene role=status`);
}

async function sinSimulacion(pagina, etiqueta) {
  if (await pagina.getByRole("button", { name: "Donar con PayPal" }).isVisible().catch(() => false)) {
    fallar(`${etiqueta}: sigue visible Donar con PayPal`);
  }
  if (await pagina.locator("[data-simulacion]").first().isVisible().catch(() => false)) {
    fallar(`${etiqueta}: siguen visibles los controles de simulación`);
  }
}

const navegador = await chromium.launch({
  executablePath: await chromeEjecutable(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  for (const vista of [
    { width: 360, height: 740 },
    { width: 1440, height: 900 },
  ]) {
    for (const caso of ["503", "red"]) {
      const servidor = crearMock({ bloqueado: caso === "503" });
      const { contexto, pagina } = await abrir(navegador, servidor, vista);
      if (caso === "red") {
        await pagina.route("**/api/donaciones**", (route) => route.abort());
      }
      await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
      const etiqueta = `${vista.width} ${caso}`;
      await avisoEnPantalla(pagina, etiqueta);
      const distintivo = await pagina.locator("[data-distintivo]").innerText();
      if (!distintivo.includes(rotuloSandbox)) fallar(`${etiqueta}: distintivo «${distintivo}»`);
      const saldos = await pagina.locator("[data-rubro-estado]").allInnerTexts();
      if (saldos.some((texto) => texto !== "Saldo no disponible")) fallar(`${etiqueta}: saldos ${saldos.join(" | ")}`);
      await sinSimulacion(pagina, etiqueta);
      await pagina.locator('[data-rubro="valoraciones"]').check();
      await pagina.locator("[data-monto]").fill("150");
      await pagina.locator("[data-revisar]").click({ force: true }).catch(() => {});
      await pagina.waitForTimeout(200);
      if (await pagina.locator("[data-revisar]").isVisible()) fallar(`${etiqueta}: Revisar mi aportación sigue visible`);
      if (await pagina.getByRole("heading", { name: "Ayuda a alguien a dar el siguiente paso" }).count() === 0) {
        fallar(`${etiqueta}: el estado no disponible salió de la selección`);
      }
      if (await pagina.locator("[data-continuar-paypal]").isVisible()) fallar(`${etiqueta}: Continuar sigue visible`);
      const prototipo = await pagina.locator("[data-prototipo]").textContent();
      if ((prototipo || "").includes("Pruebas de PayPal · Sin cargos reales")) {
        fallar(`${etiqueta}: el texto oculto conserva el distintivo anterior`);
      }
      const avisoTrasIntento = pagina.locator("[data-aviso-donaciones]");
      if (!(await avisoTrasIntento.isVisible())) fallar(`${etiqueta}: el aviso desapareció`);
      await cerrar(contexto, servidor);
    }
  }

  {
    const servidor = crearMock({ urlAjena: true });
    const { contexto, pagina, errores } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    await pagina.getByRole("button", { name: "Volver y editar" }).click();
    await pagina.locator('[data-rubro="tratamientos"]').check();
    await pagina.locator("[data-monto]").fill("200");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const creates = servidor.pedidos.filter((pedido) => pedido.accion === "crear_orden");
    if (creates.length < 2) fallar("idempotencia: no hubo un segundo intento");
    else if (creates[0].idempotencyKey === creates[1].idempotencyKey) {
      fallar("idempotencia: la edición reutilizó la misma clave");
    }
    if (creates[1] && (creates[1].rubro !== "tratamientos" || creates[1].montoMxn !== 200)) {
      fallar("idempotencia: el segundo intento no envió el monto y el destino nuevos");
    }
    const ordenNueva = [...servidor.ordenes.values()].find((orden) => orden.rubro === "tratamientos" && orden.monto === 200);
    if (!ordenNueva) fallar("idempotencia: no se creó la orden de 200 para Tratamientos");
    else {
      await pagina.goto(`${origen}/donaciones?paypal=retorno&token=${ordenNueva.id}`, { waitUntil: "networkidle" });
      await pagina.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
      const resultado = await pagina.locator("body").innerText();
      if (!resultado.includes("Tratamientos") || !resultado.includes("200")) {
        fallar("idempotencia: el resultado no confirmó 200 para Tratamientos");
      }
      if (resultado.includes("Valoraciones") && resultado.includes("150")) {
        fallar("idempotencia: se confirmó la orden anterior de 150 para Valoraciones");
      }
      const captura = servidor.pedidos.find((pedido) => pedido.accion === "capturar_orden");
      if (!captura || captura.rubro !== "tratamientos" || captura.montoMxn !== 200 || captura.ordenId !== ordenNueva.id) {
        fallar("idempotencia: la captura no mandó ordenId, rubro y montoMxn");
      }
    }
    if (errores.length) fallar(`idempotencia: ${errores.join(" | ")}`);
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    servidor.ordenes.set("ORDENSINSESION", { id: "ORDENSINSESION", rubro: "valoraciones", monto: 150, estado: "creada", folio: null });
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=ORDENSINSESION`, { waitUntil: "networkidle" });
    const capturasSinMonto = servidor.pedidos.filter((pedido) => pedido.accion === "capturar_orden");
    if (capturasSinMonto.some((pedido) => !pedido.montoMxn)) fallar("retorno sin monto: se envió una captura sin monto");
    if (!(await pagina.getByRole("heading", { name: "Confirmación de prueba" }).isVisible())) {
      fallar("retorno sin monto: la orden creada no volvió a la confirmación");
    }
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.evaluate(() => {
      const actual = JSON.parse(sessionStorage.getItem("mcc_donaciones_seleccion") || "{}");
      actual.monto = "200";
      actual.montoMxn = 200;
      sessionStorage.setItem("mcc_donaciones_seleccion", JSON.stringify(actual));
    });
    const ordenId = [...servidor.ordenes.keys()][0];
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=${ordenId}`, { waitUntil: "networkidle" });
    const texto = await pagina.locator("[data-aviso-donaciones]").innerText();
    if (!texto.includes(aviso)) fallar(`409 captura: aviso «${texto}»`);
    if (!(await pagina.getByRole("heading", { name: "Confirmación de prueba" }).isVisible())) {
      fallar("409 captura: no volvió a la confirmación");
    }
    if ((await pagina.locator("body").innerText()).includes("Sin folio")) fallar("409 captura: mostró Sin folio");
    if (servidor.ordenes.get(ordenId)?.estado === "confirmada") fallar("409 captura: la orden quedó confirmada");
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    let intentos = 0;
    await pagina.route("**/api/donaciones", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const cuerpo = route.request().postDataJSON();
      if (cuerpo?.accion === "crear_orden" && intentos === 0) {
        intentos += 1;
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ tipo: "error", codigo: "orden_distinta", mensaje: "La orden no coincide." }),
        });
      }
      return route.continue();
    });
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const nodo409 = pagina.locator("[data-aviso-donaciones]");
    const texto = (await nodo409.count()) ? await nodo409.innerText() : "";
    if (!texto.includes(aviso)) fallar(`409: no mostró el aviso aprobado («${texto}»)`);
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const creates = servidor.pedidos.filter((pedido) => pedido.accion === "crear_orden");
    if (creates.length !== 1) fallar(`409: el reintento no llegó al servidor (${creates.length})`);
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina, errores } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.route("**/api/donaciones", (route) => {
      if (route.request().method() === "POST") return route.abort();
      return route.continue();
    });
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(300);
    const nodoCrear = pagina.locator("[data-aviso-donaciones]");
    const texto = (await nodoCrear.count()) ? await nodoCrear.innerText() : "";
    if (!texto.includes(aviso)) fallar(`red al crear: aviso «${texto}»`);
    if (errores.length) fallar(`red al crear: error sin atrapar ${errores.join(" | ")}`);
    const cajaAviso = await nodoCrear.boundingBox();
    if (!cajaAviso || cajaAviso.y < 0 || cajaAviso.y > 200) fallar(`red al crear 390: el aviso quedó fuera de vista (${cajaAviso?.y})`);
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina, errores } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const ordenCaptura = [...servidor.ordenes.keys()][0];
    await pagina.route("**/api/donaciones", (route) => {
      if (route.request().method() === "POST") return route.abort();
      return route.continue();
    });
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=${ordenCaptura}`, { waitUntil: "networkidle" });
    await pagina.waitForTimeout(300);
    const nodoCaptura = pagina.locator("[data-aviso-donaciones]");
    const texto = (await nodoCaptura.count()) ? await nodoCaptura.innerText() : "";
    if (!texto.includes(aviso)) fallar(`red al capturar: aviso «${texto}»`);
    if (!pagina.url().includes("paypal=retorno") || !pagina.url().includes(`token=${ordenCaptura}`)) {
      fallar(`red al capturar: se perdieron los parámetros (${pagina.url()})`);
    }
    if (errores.length) fallar(`red al capturar: error sin atrapar ${errores.join(" | ")}`);
    if (!(await pagina.getByRole("button", { name: "Intentar de nuevo" }).isVisible())) {
      fallar("red al capturar: falta Intentar de nuevo");
    }
    if (await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).isVisible()) {
      fallar("red al capturar: volvió a mostrar Continuar a PayPal (Sandbox)");
    }
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    const confirmacion = pagina.getByRole("heading", { name: "Confirmación de prueba" });
    if (!(await confirmacion.isVisible())) fallar("atrás: no volvió a la confirmación");
    const cuerpo = await pagina.locator("body").innerText();
    if (cuerpo.includes("Sin folio")) fallar("atrás: mostró un resultado sin folio");
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    const h1Seleccion = await pagina.locator("h1:visible").count();
    if (h1Seleccion !== 1) fallar(`selección: ${h1Seleccion} h1 visibles`);
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    const axeSeleccion = await new AxeBuilder({ page: pagina }).analyze();
    for (const hallazgo of axeSeleccion.violations) fallar(`axe seleccion: ${hallazgo.id}`);
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("heading", { name: "Revisión de su aportación" }).waitFor();
    if ((await pagina.locator("h1:visible").count()) !== 1) fallar("revisión: no hay exactamente un h1 visible");
    const axeRevision = await new AxeBuilder({ page: pagina }).analyze();
    for (const hallazgo of axeRevision.violations) fallar(`axe revision: ${hallazgo.id}`);
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("heading", { name: "Confirmación de prueba" }).waitFor();
    if ((await pagina.locator("h1:visible").count()) !== 1) fallar("confirmación: no hay exactamente un h1 visible");
    const axePaypal = await new AxeBuilder({ page: pagina }).analyze();
    for (const hallazgo of axePaypal.violations) fallar(`axe confirmacion: ${hallazgo.id}`);
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const ordenId = [...servidor.ordenes.keys()][0];
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=${ordenId}`, { waitUntil: "networkidle" });
    await pagina.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
    if ((await pagina.locator("h1:visible").count()) !== 1) fallar("resultado: no hay exactamente un h1 visible");
    const axeResultado = await new AxeBuilder({ page: pagina }).analyze();
    for (const hallazgo of axeResultado.violations) fallar(`axe resultado: ${hallazgo.id}`);
    await cerrar(contexto, servidor);
  }
  for (const vista of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    for (const caso of ["503", "sandbox", "simulado"]) {
      const servidor = crearMock({ bloqueado: caso === "503", modo: caso === "simulado" ? "simulado" : "sandbox" });
      const contexto = await navegador.newContext({ viewport: vista });
      const pagina = await contexto.newPage();
      await pagina.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((lista) => {
          for (const entrada of lista.getEntries()) {
            if (!entrada.hadRecentInput) window.__cls += entrada.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await new Promise((resolve) => servidor.listen(puerto, "127.0.0.1", resolve));
      await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
      await pagina.waitForTimeout(300);
      const cls = await pagina.evaluate(() => window.__cls ?? 0);
      if (cls !== 0) fallar(`CLS ${vista.width} ${caso}: ${cls}`);
      await contexto.close();
      await new Promise((resolve) => servidor.close(resolve));
    }
  }

  {
    const servidor = crearMock({ discrepancia: true });
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const ordenId = [...servidor.ordenes.keys()][0];
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=${ordenId}`, { waitUntil: "networkidle" });
    await pagina.getByRole("heading", { name: "La verificación no coincide" }).waitFor();
    if (await pagina.getByRole("heading", { name: "Confirmación de prueba" }).isVisible()) {
      fallar("422: se quedó en la confirmación");
    }
    if (await pagina.locator("[data-aviso-donaciones]").isVisible()) fallar("422: mostró el aviso de no disponible");
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    let fallos = 0;
    await pagina.route("**/api/donaciones", (route) => {
      if (route.request().method() === "POST" && route.request().postDataJSON()?.accion === "capturar_orden" && fallos === 0) {
        fallos += 1;
        return route.abort();
      }
      return route.continue();
    });
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const ordenId = [...servidor.ordenes.keys()][0];
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=${ordenId}`, { waitUntil: "networkidle" });
    await pagina.getByRole("button", { name: "Intentar de nuevo" }).click();
    await pagina.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
    const capturas = servidor.pedidos.filter((pedido) => pedido.accion === "capturar_orden");
    if (capturas.length !== 1 || capturas[0].montoMxn !== 150 || capturas[0].rubro !== "valoraciones") {
      fallar(`reintento: capturas ${JSON.stringify(capturas)}`);
    }
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 1440, height: 900 });
    servidor.ordenes.set("ORDENCOMPLETA", {
      id: "ORDENCOMPLETA",
      rubro: "tratamientos",
      monto: 200,
      estado: "confirmada",
      folio: "DEMO-20261231-QA02",
    });
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=ORDENCOMPLETA`, { waitUntil: "networkidle" });
    await pagina.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
    if (servidor.pedidos.some((pedido) => pedido.accion === "capturar_orden")) {
      fallar("retorno completado: volvió a capturar");
    }
    const texto = await pagina.locator("body").innerText();
    if (!texto.includes("Tratamientos") || !texto.includes("200")) fallar("retorno completado: no mostró el resultado registrado");
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    await new Promise((resolve) => servidor.listen(puerto, "127.0.0.1", resolve));
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    const pagina = await contexto.newPage();
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    if (await pagina.locator("#controles-demo").isVisible()) fallar("sin JS: se ven los controles de demostración");
    if (await pagina.getByRole("button", { name: "Donar con PayPal" }).isVisible()) {
      fallar("sin JS: se ve Donar con PayPal");
    }
    await contexto.close();
    await new Promise((resolve) => servidor.close(resolve));
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    const prototipo = await pagina.locator("[data-prototipo]").textContent();
    if (prototipo !== "Esta es una prueba en PayPal Sandbox: no se hará ningún cargo real.") {
      fallar(`sandbox: prototipo «${prototipo}»`);
    }
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    const medidas = await pagina.evaluate(() => {
      const titulo = document.querySelector(".don-paypal h1");
      return { size: getComputedStyle(titulo).fontSize, width: titulo.getBoundingClientRect().width };
    });
    if (medidas.size !== "25.6px") fallar(`h1 confirmación 390: ${medidas.size}`);
    if (medidas.width < 300) fallar(`h1 confirmación 390: ancho ${medidas.width}`);
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock({ estadoCaptura: "en_revision" });
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const ordenId = [...servidor.ordenes.keys()][0];
    servidor.ordenes.get(ordenId).estado = "en_revision";
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=${ordenId}`, { waitUntil: "networkidle" });
    await pagina.getByRole("heading", { name: "Aportación en revisión" }).waitFor();
    if (await pagina.getByRole("button", { name: "Simular aviso tardío" }).isVisible()) {
      fallar("sandbox: sigue visible Simular aviso tardío");
    }
    if (await pagina.getByRole("button", { name: "Simular aviso duplicado" }).isVisible()) {
      fallar("sandbox: sigue visible Simular aviso duplicado");
    }
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    await new Promise((resolve) => servidor.listen(puerto, "127.0.0.1", resolve));
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const pagina = await contexto.newPage();
    await pagina.route("**/donaciones.js", (route) => route.abort());
    const inicio = Date.now();
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "domcontentloaded" });
    let visible = false;
    while (Date.now() - inicio < 3500) {
      visible = await pagina.locator(".page-donaciones").evaluate((nodo) => getComputedStyle(nodo).visibility === "visible");
      if (visible) break;
      await pagina.waitForTimeout(100);
    }
    const ms = Date.now() - inicio;
    if (!visible || ms > 3500) fallar(`script bloqueado: la página siguió oculta (${ms} ms)`);
    if (!(await pagina.locator(".don-portada").isVisible())) fallar("script bloqueado: la portada no se ve");
    if ((await pagina.locator("[data-distintivo]").innerText()) !== rotuloSandbox) fallar("script bloqueado: el distintivo no es el seguro");
    if (!(await pagina.locator("[data-aviso-donaciones]").isVisible())) fallar("script bloqueado: el aviso no está visible");
    if (await pagina.locator("[data-revisar]").isVisible()) fallar("script bloqueado: Revisar mi aportación visible");
    if ((await pagina.locator("body").innerText()).includes("Saldo de prueba")) fallar("script bloqueado: aparece Saldo de prueba");
    if (!(await pagina.locator(".site-header").isVisible())) fallar("script bloqueado: el encabezado no se ve");
    if (!(await pagina.locator("footer").isVisible())) fallar("script bloqueado: el pie no se ve");
    console.log(`script bloqueado: visible en ${ms} ms`);
    await contexto.close();
    await new Promise((resolve) => servidor.close(resolve));
  }

  {
    const servidor = crearMock();
    await new Promise((resolve) => servidor.listen(puerto, "127.0.0.1", resolve));
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    const pagina = await contexto.newPage();
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "domcontentloaded" });
    if (!(await pagina.locator(".page-donaciones").isVisible())) fallar("sin JS: la página no se ve");
    if (!(await pagina.locator(".don-portada").isVisible())) fallar("sin JS: la portada no se ve");
    if (!(await pagina.locator(".site-header").isVisible())) fallar("sin JS: el encabezado no se ve");
    if (!(await pagina.locator("footer").isVisible())) fallar("sin JS: el pie no se ve");
    if (await pagina.locator("#controles-demo").isVisible()) fallar("sin JS: se ven los controles de demostración");
    if ((await pagina.locator("[data-distintivo]").innerText()) !== rotuloSandbox) fallar("sin JS: el distintivo no es el seguro");
    if (!(await pagina.locator("[data-aviso-donaciones]").isVisible())) fallar("sin JS: el aviso no está visible");
    if (await pagina.locator("[data-revisar]").isVisible()) fallar("sin JS: Revisar mi aportación visible");
    if ((await pagina.locator("body").innerText()).includes("Saldo de prueba")) fallar("sin JS: aparece Saldo de prueba");
    await contexto.close();
    await new Promise((resolve) => servidor.close(resolve));
  }

  {
    const servidor = crearMock();
    await new Promise((resolve) => servidor.listen(puerto, "127.0.0.1", resolve));
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 } });
    const pagina = await contexto.newPage();
    const errores = [];
    pagina.on("pageerror", (error) => errores.push(String(error)));
    pagina.on("console", (mensaje) => {
      if (mensaje.type() === "error" && /TimeoutError|AbortError/.test(mensaje.text())) errores.push(mensaje.text());
    });
    await pagina.addInitScript(() => {
      window.__donacionesTimeoutMs = 1500;
    });
    await pagina.route("**/api/donaciones**", () => {});
    const inicio = Date.now();
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "domcontentloaded" });
    let aparecio = false;
    while (Date.now() - inicio < 4000) {
      aparecio = await pagina.locator("[data-aviso-donaciones]").isVisible().catch(() => false);
      if (aparecio) break;
      await pagina.waitForTimeout(100);
    }
    const ms = Date.now() - inicio;
    const texto = aparecio ? await pagina.locator("[data-aviso-donaciones]").innerText() : "";
    if (!aparecio || !texto.includes(aviso)) fallar(`API colgado: no apareció el aviso aprobado (${ms} ms)`);
    if (errores.length) fallar(`API colgado: ${errores.join(" | ")}`);
    console.log(`API colgado: aviso en ${ms} ms`);
    await contexto.close();
    await new Promise((resolve) => servidor.close(resolve));
  }

  for (const vista of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    for (const modo of ["sandbox", "simulado"]) {
      const servidor = crearMock({ modo, demoraMs: 7500 });
      await new Promise((resolve) => servidor.listen(puerto, "127.0.0.1", resolve));
      const contexto = await navegador.newContext({ viewport: vista });
      const pagina = await contexto.newPage();
      const inicio = Date.now();
      await pagina.goto(`${origen}/donaciones`, { waitUntil: "domcontentloaded" });
      for (const marca of [3000, 4000, 6000]) {
        const espera = (marca === 3000 ? 3200 : marca) - (Date.now() - inicio);
        if (espera > 0) await pagina.waitForTimeout(espera);
        const estado = await pagina.evaluate(() => {
          const visible = (nodo) => nodo instanceof HTMLElement && !nodo.hidden && nodo.getClientRects().length > 0 && getComputedStyle(nodo).visibility === "visible";
          if (getComputedStyle(document.querySelector(".page-donaciones")).visibility !== "visible") {
            return { oculta: true };
          }
          const revisar = document.querySelector("[data-revisar]");
          const simulacion = [...document.querySelectorAll("[data-simulacion], [data-continuar-sandbox], [data-resultado]")];
          return {
            distintivo: document.querySelector("[data-distintivo]")?.textContent?.trim() || "",
            aviso: visible(document.querySelector("[data-aviso-donaciones]")),
            avisoTexto: document.querySelector("[data-aviso-donaciones]")?.textContent || "",
            saldos: [...document.querySelectorAll("[data-rubro-estado]")].map((nodo) => nodo.textContent || ""),
            revisarVisible: visible(revisar),
            revisarDisabled: revisar instanceof HTMLButtonElement ? revisar.disabled : false,
            simulacionVisible: simulacion.some((nodo) => visible(nodo)),
            saldoPrueba: (document.body.innerText || "").includes("Saldo de prueba"),
          };
        });
        const etiqueta = `${vista.width} ${modo} ${marca}ms`;
        if (estado.oculta) fallar(`${etiqueta}: la página siguió oculta`);
        if (estado.distintivo !== rotuloSandbox) fallar(`${etiqueta}: distintivo «${estado.distintivo}»`);
        if (!estado.aviso || !estado.avisoTexto.includes(aviso)) fallar(`${etiqueta}: el aviso no está visible`);
        if (estado.saldos.some((texto) => texto !== "Saldo no disponible")) fallar(`${etiqueta}: saldos ${estado.saldos.join(" | ")}`);
        if (estado.revisarVisible) fallar(`${etiqueta}: Revisar mi aportación visible`);
        if (estado.simulacionVisible) fallar(`${etiqueta}: hay un control de simulación visible`);
        if (estado.saldoPrueba) fallar(`${etiqueta}: aparece Saldo de prueba`);
      }
      await pagina.locator("[data-revisar]").waitFor({ state: "visible" });
      const normal = await pagina.evaluate(() => ({
        distintivo: document.querySelector("[data-distintivo]")?.textContent?.trim() || "",
        avisoOculto: document.querySelector("[data-aviso-donaciones]")?.hidden === true,
        revisarVisible: document.querySelector("[data-revisar]")?.hidden === false,
        saldo: document.querySelector("[data-rubro-estado]")?.textContent || "",
      }));
      const rotuloEsperado = modo === "simulado" ? "Pruebas de PayPal · Sin cargos reales" : rotuloSandbox;
      if (normal.distintivo !== rotuloEsperado) fallar(`${vista.width} ${modo}: tras el API el distintivo es «${normal.distintivo}»`);
      if (!normal.avisoOculto) fallar(`${vista.width} ${modo}: el aviso siguió visible tras el API`);
      if (!normal.revisarVisible) fallar(`${vista.width} ${modo}: Revisar mi aportación no apareció`);
      if (!normal.saldo.includes("Saldo de prueba")) fallar(`${vista.width} ${modo}: el saldo no pasó al modo normal (${normal.saldo})`);
      await contexto.close();
      await new Promise((resolve) => servidor.close(resolve));
    }
  }

  for (const vista of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
  ]) {
    {
      const servidor = crearMock({ perderRespuesta: true });
      const { contexto, pagina } = await abrir(navegador, servidor, vista);
      await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
      await pagina.route("**/api/donaciones", (route) => {
        if (route.request().method() === "POST" && route.request().postDataJSON()?.accion === "crear_orden") return route.abort();
        return route.continue();
      });
      await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
      await pagina.locator('[data-rubro="valoraciones"]').check();
      await pagina.locator("[data-monto]").fill("150");
      await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
      await pagina.getByRole("button", { name: "Continuar" }).click();
      await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
      await pagina.waitForTimeout(300);
      const claveAntes = await pagina.evaluate(() => JSON.parse(sessionStorage.getItem("mcc_donaciones_seleccion") || "{}").ik_crear);
      await pagina.unroute("**/api/donaciones");
      await pagina.getByRole("button", { name: "Volver y editar" }).click();
      await pagina.locator("[data-revisar]").waitFor({ state: "visible" });
      if (await pagina.locator("[data-aviso-donaciones]").isVisible()) fallar(`${vista.width} volver: el aviso siguió visible`);
      await pagina.locator('[data-rubro="tratamientos"]').check();
      await pagina.locator("[data-monto]").fill("200");
      await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
      await pagina.getByRole("button", { name: "Continuar" }).click();
      await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
      await pagina.waitForTimeout(300);
      const creates = servidor.pedidos.filter((pedido) => pedido.accion === "crear_orden");
      if (creates.length < 2 || creates[1].idempotencyKey === claveAntes) {
        fallar(`${vista.width} volver: el siguiente crear_orden no llevó una clave nueva`);
      }
      await cerrar(contexto, servidor);
    }

    {
      const servidor = crearMock({ urlAjena: true });
      const { contexto, pagina } = await abrir(navegador, servidor, vista);
      await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
      await pagina.locator('[data-rubro="valoraciones"]').check();
      await pagina.locator("[data-monto]").fill("150");
      await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
      await pagina.getByRole("button", { name: "Continuar" }).click();
      await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
      await pagina.waitForTimeout(300);
      const caja = await pagina.locator("[data-aviso-donaciones]").boundingBox();
      const alto = vista.height;
      if (!caja || caja.y < 0 || caja.y + caja.height > alto) fallar(`${vista.width} URL inválida: el aviso quedó fuera de vista`);
      await cerrar(contexto, servidor);
    }

    {
      const servidor = crearMock();
      const { contexto, pagina } = await abrir(navegador, servidor, vista);
      await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
      await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
      await pagina.locator('[data-rubro="valoraciones"]').check();
      await pagina.locator("[data-monto]").fill("150");
      await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
      await pagina.getByRole("button", { name: "Continuar" }).click();
      await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
      await pagina.waitForTimeout(200);
      const ordenId = [...servidor.ordenes.keys()][0];
      await pagina.route("**/api/donaciones", (route) => {
        if (route.request().method() === "POST" && route.request().postDataJSON()?.accion === "capturar_orden") return route.abort();
        return route.continue();
      });
      await pagina.goto(`${origen}/donaciones?paypal=retorno&token=${ordenId}`, { waitUntil: "networkidle" });
      await pagina.waitForTimeout(300);
      const avisoCaja = await pagina.locator("[data-aviso-donaciones]").boundingBox();
      const botonCaja = await pagina.getByRole("button", { name: "Intentar de nuevo" }).boundingBox();
      if (!avisoCaja || avisoCaja.y < 0 || avisoCaja.y + avisoCaja.height > vista.height) {
        fallar(`${vista.width} captura: el aviso quedó fuera de vista`);
      }
      if (!botonCaja || botonCaja.y < 0 || botonCaja.y + botonCaja.height > vista.height) {
        fallar(`${vista.width} captura: Intentar de nuevo quedó fuera de vista`);
      }
      await pagina.unroute("**/api/donaciones");
      let capturas = 0;
      await pagina.route("**/api/donaciones", async (route) => {
        if (route.request().method() === "POST" && route.request().postDataJSON()?.accion === "capturar_orden") {
          capturas += 1;
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
        return route.continue();
      });
      await pagina.getByRole("button", { name: "Intentar de nuevo" }).evaluate((nodo) => {
        nodo.click();
        nodo.click();
      });
      await pagina.waitForTimeout(700);
      if (capturas !== 1) fallar(`${vista.width} captura: el doble clic mandó ${capturas} solicitudes`);
      await cerrar(contexto, servidor);
    }
  }

  {
    const servidor = crearMock({ modo: "simulado" });
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    let creates = 0;
    await pagina.route("**/api/donaciones", async (route) => {
      if (route.request().method() === "POST") {
        const accion = route.request().postDataJSON()?.accion;
        if (accion === "crear_orden" || accion === "resolver_orden") creates += 1;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      return route.continue();
    });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("button", { name: "Donar con PayPal" }).evaluate((nodo) => {
      nodo.click();
      nodo.click();
    });
    await pagina.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
    if (creates !== 2) fallar(`doble clic simulado: solicitudes ${creates}`);
    await pagina.getByRole("button", { name: "Guardar preferencia" }).waitFor();
    let cartas = 0;
    await pagina.unroute("**/api/donaciones");
    await pagina.route("**/api/donaciones", async (route) => {
      if (route.request().method() === "POST" && route.request().postDataJSON()?.accion === "cartas_donante") {
        cartas += 1;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      return route.continue();
    });
    await pagina.getByRole("button", { name: "Guardar preferencia" }).evaluate((nodo) => {
      nodo.click();
      nodo.click();
    });
    await pagina.waitForTimeout(700);
    if (cartas !== 1) fallar(`doble clic cartas: solicitudes ${cartas}`);
    await cerrar(contexto, servidor);
  }
} catch (error) {
  fallar(error instanceof Error ? error.message : String(error));
} finally {
  await navegador.close();
}

if (fallas.length) {
  console.error(`Donaciones QA (${fallas.length}):`);
  for (const falla of fallas) console.error(`- ${falla}`);
  process.exit(1);
}
console.log("Donaciones QA: no disponible, idempotencia, red, atrás y h1 correctos.");
