import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright-core";
import { chromeEjecutable } from "../scripts/servir.mjs";

const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <style>
    body { margin: 16px; }
    .nav-panel {
      display: block;
      min-height: 320px;
      padding: 16px;
      background: #f7f3ec;
    }
    .nav-panel a { display: inline-block; }
    #despues { display: inline-block; margin-top: 80px; }
  </style>
</head>
<body>
  <a id="antes" href="#antes">Antes</a>
  <details class="menu">
    <summary>Menú</summary>
    <nav class="nav nav-panel" aria-label="Secciones">
      <a href="#inicio">Inicio</a>
    </nav>
  </details>
  <a id="despues" href="#despues">Después</a>
  <script>
    window.__consultas = [];
    const matchMediaOriginal = window.matchMedia.bind(window);
    window.matchMedia = (consulta) => {
      const lista = matchMediaOriginal(consulta);
      if (String(consulta).includes("1080")) window.__consultas.push(lista);
      return lista;
    };
  </script>
  <script src="/menu-movil.js"></script>
</body>
</html>`;

function escuchar() {
  const server = createServer(async (req, res) => {
    if (req.url === "/menu-movil.js") {
      const script = await readFile(new URL("../public/menu-movil.js", import.meta.url), "utf8");
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(script);
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, origen: `http://127.0.0.1:${port}/` });
    });
  });
}

async function puntoVacio(page) {
  return page.evaluate(() => {
    const panel = document.querySelector("nav.nav-panel");
    const rect = panel.getBoundingClientRect();
    const enlaces = [...document.querySelectorAll("a, summary")].map((nodo) => nodo.getBoundingClientRect());
    const lejos = (x, y) =>
      enlaces.every((caja) => x < caja.left - 48 || x > caja.right + 48 || y < caja.top - 48 || y > caja.bottom + 48);
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const nodo = document.elementFromPoint(x, y);
    if (nodo === panel && lejos(x, y)) return { x, y };
    return null;
  });
}

test("el menú móvil no se cierra al pulsar dentro del panel", async () => {
  const { server, origen } = await escuchar();
  const navegador = await chromium.launch({
    executablePath: await chromeEjecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    const contexto = await navegador.newContext({
      hasTouch: true,
      viewport: { width: 375, height: 800 },
    });
    const pagina = await contexto.newPage();
    await pagina.goto(origen, { waitUntil: "load" });
    const menu = pagina.locator("details.menu");
    const abierto = () => menu.evaluate((nodo) => nodo.open);

    await pagina.locator("summary").click();
    const clic = await puntoVacio(pagina);
    assert.ok(clic, "no hay una zona del panel sin enlace");
    await pagina.mouse.click(clic.x, clic.y);
    assert.equal(await abierto(), true, "el clic en el relleno cerró el menú");
    const foco = await pagina.evaluate(() => {
      const menu = document.querySelector("details.menu");
      const activo = document.activeElement;
      return menu.contains(activo) || activo === document.body;
    });
    assert.equal(foco, true, "el clic dentro del panel movió el foco fuera del menú y del cuerpo");

    await menu.evaluate((nodo) => {
      nodo.open = false;
    });
    await pagina.locator("summary").tap();
    const toque = await puntoVacio(pagina);
    assert.ok(toque, "no hay una zona del panel sin enlace para el toque");
    await pagina.touchscreen.tap(toque.x, toque.y);
    assert.equal(await abierto(), true, "el toque en el relleno cerró el menú");

    await pagina.keyboard.press("Escape");
    assert.equal(await abierto(), false);
    assert.equal(
      await pagina.evaluate(() => document.activeElement === document.querySelector("summary")),
      true,
    );

    await pagina.locator("summary").click();
    await pagina.locator("#antes").focus();
    await pagina.locator("summary").focus();
    await pagina.keyboard.press("Shift+Tab");
    assert.equal(await abierto(), false, "Shift+Tab hacia fuera no cerró el menú");

    await pagina.locator("summary").click();
    await pagina.locator("nav a").focus();
    await pagina.keyboard.press("Tab");
    assert.equal(await abierto(), false, "Tab hacia fuera no cerró el menú");
    assert.equal(
      await pagina.evaluate(() => document.activeElement === document.querySelector("summary")),
      false,
      "Tab devolvió el foco al summary",
    );

    await pagina.locator("summary").click();
    await pagina.locator("#despues").focus();
    await pagina.locator("#despues").dispatchEvent("pointerdown");
    assert.equal(await abierto(), false, "pointerdown fuera no cerró el menú");
    assert.equal(
      await pagina.evaluate(() => document.activeElement === document.querySelector("summary")),
      false,
      "pointerdown fuera devolvió el foco al summary",
    );

    await pagina.locator("summary").click();
    await pagina.evaluate(() => {
      const consulta = window.__consultas[0];
      consulta.dispatchEvent(new MediaQueryListEvent("change", { matches: true, media: consulta.media }));
    });
    assert.equal(await abierto(), false, "el paso a 1080 no cerró el menú");
  } finally {
    await navegador.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

const htmlContiguo = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="stylesheet" href="/global.css" />
</head>
<body>
  <header class="site-header">
    <div class="header-bar">
      <details class="menu" open>
        <summary>Menú</summary>
        <nav class="nav nav-panel" aria-label="Secciones">
          <a href="#inicio">Inicio</a>
          <a href="#residencia">Residencia</a>
          <a href="#estabilizacion">Estabilización</a>
          <a href="#consulta">Consulta</a>
          <a href="#historia">Historia</a>
          <a href="#contacto">Contacto</a>
        </nav>
      </details>
    </div>
  </header>
</body>
</html>`;

test("los enlaces del panel móvil miden al menos 44 px y quedan pegados", async () => {
  const server = createServer(async (req, res) => {
    if (req.url === "/global.css") {
      const css = await readFile(new URL("../src/styles/global.css", import.meta.url), "utf8");
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(css);
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(htmlContiguo);
  });
  const origen = await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}/`));
  });
  const navegador = await chromium.launch({
    executablePath: await chromeEjecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    const pagina = await navegador.newPage({ viewport: { width: 375, height: 812 } });
    await pagina.goto(origen, { waitUntil: "load" });
    const cajas = await pagina.locator("nav.nav-panel a").evaluateAll((nodos) =>
      nodos.map((nodo) => {
        const caja = nodo.getBoundingClientRect();
        return { top: caja.top, bottom: caja.bottom, height: caja.height };
      }),
    );
    assert.ok(cajas.length >= 2);
    for (let i = 0; i < cajas.length; i += 1) {
      assert.ok(cajas[i].height >= 44, `altura ${cajas[i].height}`);
      if (i > 0) assert.ok(Math.abs(cajas[i].top - cajas[i - 1].bottom) < 0.5);
    }
  } finally {
    await navegador.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
