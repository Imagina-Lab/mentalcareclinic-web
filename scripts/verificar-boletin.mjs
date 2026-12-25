import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { generarCorreo, marcadoresPendientes } from "./boletin/generar-correo.mjs";
import { chromeEjecutable, servir } from "./servir.mjs";
import { mkdtemp, readdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.CHAT_DEV_LOCAL = "1";
process.env.BOLETIN_TOKEN_SECRET = process.env.BOLETIN_TOKEN_SECRET || "secreto-e2e-boletin-local";
process.env.BOLETIN_MODE = "";

const puerto = 8797;
const origen = `http://127.0.0.1:${puerto}`;
const errores = [];
const vistas = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];
const paginas = [
  "/publicaciones",
  "/publicaciones/2026-12",
  "/publicaciones/confirmar",
  "/publicaciones/baja",
];

function fallar(mensaje) {
  errores.push(mensaje);
}

function externo(url) {
  try {
    const destino = new URL(url);
    return destino.origin !== origen;
  } catch {
    return false;
  }
}

const servidor = await servir("dist", puerto);
const navegador = await chromium.launch({
  executablePath: await chromeEjecutable(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  const png = await stat("public/boletin/logo-correo.png");
  const webp = await stat("public/boletin/logo-boletin.webp");
  if (png.size >= 40 * 1024) fallar(`logo-correo.png pesa ${png.size} bytes`);
  if (webp.size >= 10 * 1024) fallar(`logo-boletin.webp pesa ${webp.size} bytes`);
  const originales = [];
  async function buscarLogoOriginal(dir) {
    const entradas = await readdir(dir, { withFileTypes: true });
    for (const entrada of entradas) {
      if (entrada.name === "node_modules" || entrada.name === ".git" || entrada.name === "dist") continue;
      const completo = path.join(dir, entrada.name);
      if (entrada.isDirectory()) await buscarLogoOriginal(completo);
      else if (entrada.name === "logo1.png") originales.push(completo);
    }
  }
  await buscarLogoOriginal(".");
  if (originales.length) fallar(`logo1.png no debe estar en el repo: ${originales.join(", ")}`);

  const tmp = await mkdtemp(path.join(tmpdir(), "mcc-boletin-e2e-"));
  const revision = await generarCorreo({
    modo: "revision",
    logo: "https://preview.example/boletin/logo-correo.png",
    edicion: "https://preview.example/publicaciones/2026-12",
    aviso: "https://preview.example/avisodeprivacidad",
    baja: "https://preview.example/publicaciones/baja?t=revision",
    salida: tmp,
  });
  if (marcadoresPendientes(revision.html).length || marcadoresPendientes(revision.txt).length) {
    fallar("la copia de revisión dejó marcadores");
  }
  for (const marca of ["__LOGO_HTTPS__", "__EDICION_HTTPS__", "__AVISO_HTTPS__", "{{{RESEND_UNSUBSCRIBE_URL}}}"]) {
    if (revision.html.includes(marca) || revision.txt.includes(marca)) {
      fallar(`quedó el marcador ${marca}`);
    }
  }

  for (const vista of vistas) {
    const contexto = await navegador.newContext({ viewport: vista });
    const pagina = await contexto.newPage();
    const pedidos = [];
    pagina.on("request", (req) => {
      if (externo(req.url())) pedidos.push(req.url());
    });
    await pagina.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((lista) => {
        for (const entrada of lista.getEntries()) {
          if (!entrada.hadRecentInput) window.__cls += entrada.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    for (const ruta of paginas) {
      pedidos.length = 0;
      await pagina.goto(`${origen}${ruta}`, { waitUntil: "networkidle" });
      await pagina.evaluate(() => document.fonts?.ready);
      const medida = await pagina.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        cls: window.__cls ?? 0,
        h1: document.querySelectorAll("h1").length,
      }));
      if (medida.overflow > 0) fallar(`${ruta} ${vista.width}: desborde ${medida.overflow}`);
      if (medida.cls !== 0) fallar(`${ruta} ${vista.width}: CLS ${medida.cls}`);
      if (medida.h1 !== 1) fallar(`${ruta}: h1 ${medida.h1}`);
      if (pedidos.length) fallar(`${ruta} ${vista.width}: peticiones externas ${pedidos.join(", ")}`);
      const axe = await new AxeBuilder({ page: pagina }).analyze();
      for (const hallazgo of axe.violations) {
        fallar(`${ruta} ${vista.width}: axe ${hallazgo.id} (${hallazgo.impact})`);
      }
    }

    await pagina.goto(`${origen}/publicaciones`, { waitUntil: "networkidle" });
    await pagina.keyboard.press("Tab");
    const foco = await pagina.evaluate(() => {
      const activo = document.activeElement;
      if (!(activo instanceof HTMLElement)) return "";
      const estilo = getComputedStyle(activo);
      return `${activo.tagName}:${estilo.outlineStyle}:${estilo.outlineWidth}`;
    });
    if (!foco) fallar(`${vista.width}: no hay foco de teclado`);

    await contexto.close();
  }

  const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 } });
  const pagina = await contexto.newPage();
  await pagina.goto(`${origen}/publicaciones`, { waitUntil: "networkidle" });
  const casilla = pagina.locator('input[name="consentimiento"]');
  if (await casilla.isChecked()) fallar("la casilla de consentimiento no debe venir marcada");
  await pagina.locator("#boletin-correo").fill("info@mentalcareclinic.com");
  await casilla.check();
  await pagina.getByRole("button", { name: "Suscribirme" }).click();
  await pagina.locator("[data-boletin-estado]").getByText("Si la dirección es válida").waitFor();
  const confirmar = pagina.getByRole("link", { name: "Abrir la página de confirmación simulada" });
  await confirmar.click();
  await pagina.getByRole("button", { name: "Confirmar mi suscripción" }).waitFor();
  if (await pagina.locator("[data-boletin-estado]").innerText()) {
    fallar("confirmar no debe ejecutarse al cargar");
  }
  await pagina.getByRole("button", { name: "Confirmar mi suscripción" }).click();
  await pagina.locator("[data-boletin-estado]").getByText("Tu suscripción está activa").waitFor();
  await pagina.getByRole("link", { name: "Abrir la página de baja simulada" }).click();
  await pagina.getByRole("button", { name: "Cancelar suscripción" }).waitFor();
  if ((await pagina.locator("[data-boletin-estado]").innerText()).trim()) {
    fallar("la baja no debe ejecutarse al cargar");
  }
  await pagina.getByRole("button", { name: "Cancelar suscripción" }).click();
  await pagina.locator("[data-boletin-estado]").getByText("Cancelaste tu suscripción").waitFor();

  await pagina.goto(`${origen}/boletin`, { waitUntil: "networkidle" });
  if (!pagina.url().includes("/publicaciones")) fallar(`/boletin no redirigió: ${pagina.url()}`);
  await pagina.goto(`${origen}/boletin/2026-12`, { waitUntil: "networkidle" });
  if (!pagina.url().includes("/publicaciones/2026-12")) {
    fallar(`/boletin/2026-12 no redirigió: ${pagina.url()}`);
  }

  await pagina.goto(`${origen}/publicaciones/2026-12`, { waitUntil: "networkidle" });
  for (const ancla of ["depre", "mundo", "articulo", "mexico"]) {
    if ((await pagina.locator(`#${ancla}`).count()) !== 1) fallar(`falta el ancla #${ancla}`);
  }
  if ((await pagina.getByText("medicina general").count()) !== 0) {
    fallar("la edición renderizó medicina general");
  }
  if ((await pagina.getByText("Estancia Breve para Estabilización (EREP)").count()) < 1) {
    fallar("falta el nombre aprobado de EREP");
  }
  const sumario = await pagina.evaluate(() => {
    const lista = document.querySelector(".boletin-sumario ol");
    if (!lista) return { ok: false, motivo: "falta la lista del sumario" };
    const estilo = getComputedStyle(lista);
    const texto = lista.innerText.replace(/\s+/g, " ");
    return {
      ok: estilo.listStyleType === "none" && !/\b[1-4]\.\s*0[1-4]\b/.test(texto),
      estilo: estilo.listStyleType,
      texto: texto.slice(0, 80),
    };
  });
  if (!sumario.ok) fallar(`Sumario con doble numeración: ${JSON.stringify(sumario)}`);
  const pie = await pagina.locator(".boletin-pie-legal").innerText();
  const direccion = "Av. 15 Norte Oriente núm. 539, col. La Pimienta, C.P. 29034, Tuxtla Gutiérrez, Chiapas.";
  const veces = pie.split(direccion).length - 1;
  if (veces !== 1) fallar(`la dirección del pie aparece ${veces} veces`);
  await pagina.emulateMedia({ media: "print" });
  const impresion = await pagina.evaluate(() => {
    const oculto = (sel) => {
      const nodo = document.querySelector(sel);
      if (!nodo) return true;
      return getComputedStyle(nodo).display === "none";
    };
    return {
      header: oculto(".site-header"),
      footer: oculto(".site-footer"),
      boton: oculto("[data-boletin-imprimir]"),
      logo: Boolean(document.querySelector(".boletin-logo")),
    };
  });
  if (!impresion.header || !impresion.footer || !impresion.boton || !impresion.logo) {
    fallar(`impresión incompleta ${JSON.stringify(impresion)}`);
  }
  await pagina.emulateMedia({ media: "screen" });

  await pagina.setViewportSize({ width: 390, height: 844 });
  await pagina.goto(`${origen}/publicaciones/2026-12`, { waitUntil: "networkidle" });
  await pagina.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const zoom = await pagina.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (zoom > 2) fallar(`zoom 200%: desborde ${zoom}`);

  const html = await readFile("dist/publicaciones/2026-12/index.html", "utf8");
  if (html.includes("<footer") && html.includes("El amor lo-cura todo") && /<footer[\s\S]*El amor lo-cura todo/.test(html)) {
    fallar("el pie legal del boletín no debe ir en el footer global");
  }
  if (!html.includes("boletin-pie-legal")) fallar("falta el pie legal en el cuerpo");
  if (html.includes("{{{") || html.includes("__LOGO_HTTPS__")) fallar("la edición publicó marcadores");

  await contexto.close();
} catch (error) {
  fallar(error instanceof Error ? error.message : String(error));
} finally {
  await navegador.close();
  await new Promise((resolve) => servidor.close(resolve));
}

if (errores.length) {
  console.error(`Boletín (${errores.length}):`);
  for (const error of errores) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  "Boletín correcto: vistas, axe, CLS 0, teclado, zoom 200 %, flujo simulado, redirecciones, impresión y sin peticiones externas.",
);
