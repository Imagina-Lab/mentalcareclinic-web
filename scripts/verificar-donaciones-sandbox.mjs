import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { chromeEjecutable } from "./servir.mjs";

const puerto = 8796;
const origen = `http://127.0.0.1:${puerto}`;
const rotulo = "Sandbox · Sin cargos reales";
const csp = JSON.parse(await readFile("vercel.json", "utf8")).routes.find((ruta) => ruta.headers?.["Content-Security-Policy"])
  ?.headers["Content-Security-Policy"];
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
  res.writeHead(estado, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(cuerpo));
}

async function archivoDe(ruta) {
  const limpia = ruta === "/" ? "/index.html" : ruta;
  const candidatos = [
    path.join("dist", limpia),
    path.join("dist", limpia, "index.html"),
    path.join("dist", `${limpia}.html`),
  ];
  for (const candidato of candidatos) {
    try {
      const info = await stat(candidato);
      if (info.isFile()) return candidato;
    } catch {
      /* siguiente */
    }
  }
  return null;
}

function crearMock({ bloqueado = false, estadoCaptura = "confirmada" } = {}) {
  const ordenes = new Map();
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", origen);
    if (url.pathname === "/api/donaciones") {
      if (bloqueado) {
        json(res, 503, {
          tipo: "error",
          codigo: "sandbox_no_configurado",
          mensaje: "PayPal Sandbox no está configurado.",
        });
        return;
      }
      if (req.method === "GET") {
        json(res, 200, { modo: "sandbox", rotulo, rubros, cartas: null });
        return;
      }
      const trozos = [];
      for await (const trozo of req) trozos.push(trozo);
      const cuerpo = JSON.parse(Buffer.concat(trozos).toString("utf8") || "{}");
      if (cuerpo.accion === "crear_orden") {
        const id = "SANDBOXORDER1";
        ordenes.set(id, { id, rubro: cuerpo.rubro, monto: cuerpo.montoMxn, estado: "creada", folio: null });
        json(res, 200, {
          modo: "sandbox",
          rotulo,
          rubros,
          operacion: ordenes.get(id),
          urlAprobacion: `https://www.sandbox.paypal.com/checkoutnow?token=${id}`,
        });
        return;
      }
      if (cuerpo.accion === "capturar_orden" || cuerpo.accion === "cancelar_orden") {
        const orden = ordenes.get(cuerpo.ordenId);
        if (cuerpo.accion === "capturar_orden" && (!cuerpo.rubro || cuerpo.montoMxn == null)) {
          json(res, 400, { tipo: "error", codigo: "solicitud_invalida", mensaje: "No pudimos leer la solicitud." });
          return;
        }
        if (!orden) {
          json(res, 400, { tipo: "error", codigo: "solicitud_invalida", mensaje: "No pudimos leer la solicitud." });
          return;
        }
        if (cuerpo.accion === "capturar_orden" && (cuerpo.rubro !== orden.rubro || Number(cuerpo.montoMxn) !== Number(orden.monto))) {
          json(res, 409, { tipo: "error", codigo: "orden_no_coincide", mensaje: "La orden no coincide con el monto o el destino." });
          return;
        }
        orden.estado = cuerpo.accion === "cancelar_orden" ? "cancelada" : estadoCaptura;
        orden.folio = orden.estado === "confirmada" ? "DEMO-20261231-ABCD" : null;
        json(res, orden.estado === "discrepancia" ? 422 : 200, {
          modo: "sandbox",
          rotulo,
          rubros,
          operacion: orden,
          mensaje: orden.estado === "confirmada" ? "Gracias por apoyar el acceso al cuidado de la salud mental" : undefined,
        });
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
    const ext = path.extname(archivo);
    res.writeHead(200, {
      "Content-Type": tipos.get(ext) || "application/octet-stream",
      ...(csp ? { "Content-Security-Policy": csp } : {}),
    });
    res.end(await readFile(archivo));
  });
}

async function abrir(navegador, servidor, vista) {
  await new Promise((resolve) => servidor.listen(puerto, "127.0.0.1", resolve));
  const contexto = await navegador.newContext({ viewport: vista });
  const pagina = await contexto.newPage();
  const consola = [];
  pagina.on("pageerror", (error) => consola.push(String(error)));
  pagina.on("console", (msg) => {
    if (msg.type() === "error") consola.push(msg.text());
    if ((msg.type() === "warning" || msg.type() === "error") && msg.text().includes("Content Security Policy")) {
      consola.push(msg.text());
    }
  });
  return { contexto, pagina, consola };
}

async function cerrar(contexto, servidor) {
  await contexto.close();
  await new Promise((resolve) => servidor.close(resolve));
}

async function llegarAPayPal(pagina) {
  await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
  await pagina.locator('[data-rubro="valoraciones"]').check();
  await pagina.locator("[data-monto]").fill("150");
  await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
  await pagina.getByRole("heading", { name: "Revisión de su aportación" }).waitFor();
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("heading", { name: "Confirmación de prueba" }).waitFor();
}

const navegador = await chromium.launch({
  executablePath: await chromeEjecutable(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  for (const vista of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    const servidor = crearMock();
    const { contexto, pagina, consola } = await abrir(navegador, servidor, vista);
    let destino = "";
    await pagina.route("https://www.sandbox.paypal.com/**", async (route) => {
      destino = route.request().url();
      await route.abort();
    });
    await llegarAPayPal(pagina);
    const etiqueta = await pagina.locator("[data-distintivo]").innerText();
    if (!etiqueta.includes(rotulo)) fallar(`${vista.width}: el rótulo no vino del servidor (${etiqueta})`);
    if (await pagina.locator("[data-simulacion]").first().isVisible()) {
      fallar(`${vista.width}: siguen visibles los botones de simulación`);
    }
    const boton = pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" });
    if (!(await boton.isVisible())) fallar(`${vista.width}: falta el botón de Sandbox`);
    await boton.click();
    await pagina.waitForTimeout(300);
    if (destino !== "https://www.sandbox.paypal.com/checkoutnow?token=SANDBOXORDER1") {
      fallar(`${vista.width}: la redirección no usó la URL del servidor (${destino})`);
    }
    if (consola.length) fallar(`${vista.width}: consola ${consola.join(" | ")}`);
    await cerrar(contexto, servidor);
  }

  const resultados = [
    ["confirmada", "Gracias por apoyar el acceso al cuidado de la salud mental"],
    ["en_revision", "Aportación en revisión"],
    ["cancelada", "Aportación cancelada"],
    ["rechazada", "Aportación rechazada"],
  ];
  for (const [estado, titulo] of resultados) {
    const servidor = crearMock({ estadoCaptura: estado });
    const { contexto, pagina, consola } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await llegarAPayPal(pagina);
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    const paypal = estado === "cancelada" ? "cancelado" : "retorno";
    await pagina.goto(`${origen}/donaciones?paypal=${paypal}&token=SANDBOXORDER1`, { waitUntil: "networkidle" });
    await pagina.getByRole("heading", { name: titulo }).waitFor();
    const visible = await pagina.locator("[data-distintivo]").innerText();
    if (!visible.includes(rotulo)) fallar(`regreso ${estado}: el rótulo no vino del servidor`);
    if (consola.length) fallar(`regreso ${estado}: consola ${consola.join(" | ")}`);
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock();
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.route("https://www.sandbox.paypal.com/**", (route) => route.abort());
    await llegarAPayPal(pagina);
    await pagina.getByRole("button", { name: "Continuar a PayPal (Sandbox)" }).click();
    await pagina.waitForTimeout(200);
    await pagina.goto(`${origen}/donaciones?paypal=retorno&token=NOEXISTE`, { waitUntil: "networkidle" });
    const aviso = await pagina.locator("[data-aviso-donaciones]").innerText();
    if (!aviso.includes("Las donaciones no están disponibles en este momento. Por favor, intente de nuevo más tarde.")) {
      fallar(`token ajeno: aviso «${aviso}»`);
    }
    await cerrar(contexto, servidor);
  }

  {
    const servidor = crearMock({ bloqueado: true });
    const { contexto, pagina } = await abrir(navegador, servidor, { width: 390, height: 844 });
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    const aviso = await pagina.locator("[data-aviso-donaciones]").innerText();
    if (!aviso.includes("Las donaciones no están disponibles en este momento. Por favor, intente de nuevo más tarde.")) {
      fallar(`503: aviso «${aviso}»`);
    }
    if (!(await pagina.getByRole("heading", { name: "¿Qué te gustaría apoyar?" }).isVisible())) {
      fallar("503: la vista de donaciones se rompió");
    }
    await cerrar(contexto, servidor);
  }
} catch (error) {
  fallar(error instanceof Error ? error.message : String(error));
} finally {
  await navegador.close();
}

if (fallas.length) {
  console.error(`Donaciones Sandbox E2E (${fallas.length}):`);
  for (const falla of fallas) console.error(`- ${falla}`);
  process.exit(1);
}
console.log("Donaciones Sandbox: redirección, regreso, rótulo y 503 correctos.");
