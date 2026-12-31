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
      if (opciones.bloqueado) {
        json(res, 503, { tipo: "error", codigo: "sandbox_no_configurado", mensaje: "PayPal Sandbox no está configurado." });
        return;
      }
      if (req.method === "GET") {
        const ordenId = url.searchParams.get("ordenId");
        const operacion = ordenId ? ordenes.get(ordenId) ?? null : undefined;
        json(res, 200, { modo: "sandbox", rotulo: rotuloSandbox, rubros, cartas: null, ...(ordenId ? { operacion } : {}) });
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
        orden.estado = "confirmada";
        orden.folio = "DEMO-20261231-QA01";
        json(res, 200, { modo: "sandbox", rotulo: rotuloSandbox, rubros, operacion: orden });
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
      await pagina.locator("[data-revisar]").click();
      await pagina.getByRole("heading", { name: "Revisión de su aportación" }).waitFor();
      await avisoEnPantalla(pagina, `${etiqueta} revisión`);
      if (await pagina.locator("[data-continuar-paypal]").isEnabled()) {
        fallar(`${etiqueta}: el avance a confirmación sigue habilitado`);
      }
      const avisoTrasIntento = pagina.locator("[data-aviso-donaciones]");
      if (!(await avisoTrasIntento.isVisible())) fallar(`${etiqueta}: el aviso desapareció en la revisión`);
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
    const texto = await pagina.locator("[data-aviso-donaciones]").innerText();
    if (!texto.includes(aviso)) fallar(`400 captura: aviso «${texto}»`);
    if (!(await pagina.getByRole("heading", { name: "Confirmación de prueba" }).isVisible())) {
      fallar("400 captura: no volvió a la confirmación");
    }
    if ((await pagina.locator("body").innerText()).includes("Sin folio")) fallar("400 captura: mostró Sin folio");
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
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina, errores } = await abrir(navegador, servidor, { width: 390, height: 844 });
    servidor.ordenes.set("SANDBOXORDEN987", {
      id: "SANDBOXORDEN987",
      rubro: "valoraciones",
      monto: 150,
      estado: "creada",
      folio: null,
    });
    await pagina.route("**/api/donaciones", (route) => {
      if (route.request().method() === "POST") return route.abort();
      return route.continue();
    });
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=SANDBOXORDEN987`, { waitUntil: "networkidle" });
    await pagina.waitForTimeout(300);
    const nodoCaptura = pagina.locator("[data-aviso-donaciones]");
    const texto = (await nodoCaptura.count()) ? await nodoCaptura.innerText() : "";
    if (!texto.includes(aviso)) fallar(`red al capturar: aviso «${texto}»`);
    if (!pagina.url().includes("paypal=retorno") || !pagina.url().includes("token=SANDBOXORDEN987")) {
      fallar(`red al capturar: se perdieron los parámetros (${pagina.url()})`);
    }
    if (errores.length) fallar(`red al capturar: error sin atrapar ${errores.join(" | ")}`);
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
