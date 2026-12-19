import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { chromeEjecutable } from "../scripts/servir.mjs";
import { advertenciasChat, chatUi, saludoApertura } from "../src/content/chat.mjs";

const PUERTO = 8798;

function pagina() {
  return `<!doctype html>
<html lang="es-MX">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Chat de Inicio</title>
    <link rel="stylesheet" href="/tokens.css" />
    <link rel="stylesheet" href="/global.css" />
  </head>
  <body>
    <main>
      <section class="wrap block chat" aria-labelledby="chat-titulo">
        <h1 id="chat-titulo">Asistente informativo</h1>
        <div class="chat-caja" data-chat data-max-turnos="12" hidden>
          <div class="chat-mensajes chat-historial" data-chat-historial aria-live="polite">
            <div class="chat-mensaje chat-mensaje--asistente" data-chat-saludo data-chat-paso="1">
              <p>${saludoApertura}</p>
            </div>
            <div class="chat-mensaje chat-mensaje--asistente" data-chat-saludo data-chat-paso="2" hidden>
              <p>${advertenciasChat.automatizado}</p>
              <p>${advertenciasChat.datos}</p>
              <p>
                ${advertenciasChat.emergenciaAntes}<a href="tel:911" aria-label="Llame al 911">911</a>${advertenciasChat.emergenciaEntre}<a href="tel:8009112000" aria-label="Llame al 800 911 2000">800 911 2000</a>${advertenciasChat.emergenciaDespues}
              </p>
              <p>
                ${advertenciasChat.privacidadAntes}<a href="/avisodeprivacidad">${advertenciasChat.privacidadEnlace}</a>${advertenciasChat.privacidadDespues}
              </p>
              <p>${advertenciasChat.residencial}</p>
              <p>${advertenciasChat.consulta}</p>
              <p>${advertenciasChat.nombre}</p>
            </div>
            <p class="chat-iniciar">
              <button class="btn btn-primary" type="button" data-chat-iniciar>${chatUi.iniciar}</button>
            </p>
          </div>
          <form class="chat-form" data-chat-form hidden>
            <label for="chat-mensaje">${chatUi.etiquetaCampo}</label>
            <textarea id="chat-mensaje" name="mensaje" maxlength="${chatUi.maxMensaje}" rows="2" required disabled></textarea>
            <button class="btn btn-primary" type="submit" disabled>${chatUi.enviar}</button>
          </form>
          <p class="chat-estado" data-chat-estado hidden></p>
        </div>
        <div class="chat-apagado chat-respaldo" data-chat-respaldo>
          <p>Para informes, puede llamarnos o escribirnos por WhatsApp.</p>
        </div>
      </section>
    </main>
    <script type="module" src="/chat-inicio.js"></script>
  </body>
</html>`;
}

async function conPagina(fn) {
  const [script, tokens, global] = await Promise.all([
    readFile(new URL("../src/scripts/chat.js", import.meta.url)),
    readFile(new URL("../src/styles/tokens.css", import.meta.url)),
    readFile(new URL("../src/styles/global.css", import.meta.url)),
  ]);
  const servidor = createServer(async (req, res) => {
    if (req.url === "/chat-inicio.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(script);
      return;
    }
    if (req.url === "/tokens.css") {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(tokens);
      return;
    }
    if (req.url === "/global.css") {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(global);
      return;
    }
    if (req.url === "/api/chat" && req.method === "POST") {
      res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ texto: "Puede escribirnos por WhatsApp al 961 100 3707." }));
      return;
    }
    if (req.url === "/avisodeprivacidad") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<!doctype html><html lang='es-MX'><title>Aviso</title><p>Aviso</p></html>");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(pagina());
  });
  await new Promise((resolve) => servidor.listen(PUERTO, "127.0.0.1", resolve));
  const navegador = await chromium.launch({
    executablePath: await chromeEjecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const contexto = await navegador.newContext();
  try {
    const paginaNavegador = await contexto.newPage();
    await fn(paginaNavegador);
  } finally {
    await contexto.close();
    await navegador.close();
    await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
  }
}

test("Paso 1: saludo breve, botón Iniciar charla y sin campo activo", async () => {
  await conPagina(async (paginaNavegador) => {
    await paginaNavegador.goto(`http://127.0.0.1:${PUERTO}/`);
    await paginaNavegador.waitForSelector("[data-chat]:not([hidden])");
    const visible = await paginaNavegador.locator("[data-chat-historial]").innerText();
    assert.equal(visible.includes(saludoApertura), true);
    assert.equal(visible.includes("no sustituye la atención médica"), false);
    assert.equal(visible.includes("datos médicos"), false);
    assert.equal(await paginaNavegador.getByRole("button", { name: "Iniciar charla" }).isVisible(), true);
    assert.equal(await paginaNavegador.locator("[data-chat-form]").isHidden(), true);
    assert.equal(await paginaNavegador.locator("#chat-mensaje").isDisabled(), true);
    assert.equal(await paginaNavegador.locator("button[type='submit']").isDisabled(), true);
  });
});

test("Paso 2: advertencias, privacidad, formulario habilitado y foco en el campo", async () => {
  await conPagina(async (paginaNavegador) => {
    await paginaNavegador.setViewportSize({ width: 390, height: 844 });
    await paginaNavegador.goto(`http://127.0.0.1:${PUERTO}/`);
    await paginaNavegador.waitForSelector("[data-chat]:not([hidden])");
    await paginaNavegador.getByRole("button", { name: "Iniciar charla" }).click();
    await paginaNavegador.waitForSelector("[data-chat-paso='2']:not([hidden])");
    assert.equal(await paginaNavegador.locator("[data-chat-iniciar]").isHidden(), true);
    const aviso = await paginaNavegador.locator("[data-chat-paso='2']").innerText();
    for (const punto of [
      "asistente informativo automatizado",
      "no sustituye la atención médica ni psicológica",
      "datos médicos, síntomas, diagnósticos",
      "911",
      "800 911 2000",
      "961 100 3707",
      "961 369 2795",
      "nombre de pila",
    ]) {
      assert.equal(aviso.includes(punto), true, punto);
    }
    assert.equal(await paginaNavegador.locator("[data-chat-paso='2'] a[href='/avisodeprivacidad']").count(), 1);
    assert.equal(await paginaNavegador.locator("[data-chat-form]").isVisible(), true);
    assert.equal(await paginaNavegador.locator("#chat-mensaje").isDisabled(), false);
    assert.equal(await paginaNavegador.evaluate(() => document.activeElement?.id), "chat-mensaje");
    const scroll = await paginaNavegador.locator("[data-chat-historial]").evaluate((nodo) => ({
      overflowY: getComputedStyle(nodo).overflowY,
      height: nodo.getBoundingClientRect().height,
      scrollTop: nodo.scrollTop,
      scrollHeight: nodo.scrollHeight,
      clientHeight: nodo.clientHeight,
    }));
    assert.equal(scroll.overflowY, "auto");
    assert.ok(scroll.height >= 280 && scroll.height <= 420);
    const visibles = await paginaNavegador.evaluate(() => {
      const historial = document.querySelector("[data-chat-historial]");
      const paso2 = document.querySelector("[data-chat-paso='2']");
      const caja = historial.getBoundingClientRect();
      const parrafos = [...paso2.querySelectorAll("p")];
      const primera = parrafos[0]?.getBoundingClientRect();
      const emergencia = parrafos.find((nodo) => (nodo.textContent ?? "").includes("911"))?.getBoundingClientRect();
      const enlace911 = paso2.querySelector("a[href='tel:911']")?.getBoundingClientRect();
      const dentro = (rect) =>
        Boolean(rect && rect.top >= caja.top - 1 && rect.bottom <= caja.bottom + 1 && rect.height > 0);
      return { primera: dentro(primera), emergencia: dentro(emergencia), enlace911: dentro(enlace911) };
    });
    assert.equal(visibles.primera, true);
    assert.equal(visibles.emergencia, true);
    assert.equal(visibles.enlace911, true);
  });
});

test("el contenedor de mensajes no hace crecer la página y baja al último mensaje", async () => {
  await conPagina(async (paginaNavegador) => {
    await paginaNavegador.setViewportSize({ width: 1280, height: 800 });
    await paginaNavegador.goto(`http://127.0.0.1:${PUERTO}/`);
    await paginaNavegador.waitForSelector("[data-chat]:not([hidden])");
    await paginaNavegador.getByRole("button", { name: "Iniciar charla" }).click();
    await paginaNavegador.waitForSelector("#chat-mensaje:not([disabled])");
    const alturaInicial = await paginaNavegador.evaluate(() => document.documentElement.scrollHeight);
    const cajaInicial = await paginaNavegador.locator("[data-chat]").evaluate((nodo) => nodo.getBoundingClientRect().height);
    for (let i = 1; i <= 6; i += 1) {
      await paginaNavegador.fill("#chat-mensaje", `Mensaje de prueba ${i} con texto suficiente para ocupar varias líneas en el historial.`);
      await paginaNavegador.click("button[type='submit']");
      await paginaNavegador.waitForFunction(
        (n) => document.querySelectorAll(".chat-mensaje--usuario").length === n,
        i,
      );
    }
    const medida = await paginaNavegador.evaluate(() => {
      const historial = document.querySelector("[data-chat-historial]");
      return {
        pagina: document.documentElement.scrollHeight,
        caja: document.querySelector("[data-chat]")?.getBoundingClientRect().height ?? 0,
        overflowY: historial ? getComputedStyle(historial).overflowY : "",
        scrollTop: historial?.scrollTop ?? 0,
        scrollHeight: historial?.scrollHeight ?? 0,
        clientHeight: historial?.clientHeight ?? 0,
      };
    });
    assert.equal(medida.overflowY, "auto");
    assert.equal(medida.pagina, alturaInicial);
    assert.equal(Math.round(medida.caja), Math.round(cajaInicial));
    assert.ok(medida.scrollHeight > medida.clientHeight);
    assert.ok(medida.scrollTop + medida.clientHeight >= medida.scrollHeight - 2);
  });
});

test("el chat queda centrado, sin desborde horizontal, y axe no reporta violaciones", async () => {
  await conPagina(async (paginaNavegador) => {
    for (const ancho of [375, 390, 768, 1280, 1440]) {
      await paginaNavegador.setViewportSize({ width: ancho, height: 900 });
      await paginaNavegador.goto(`http://127.0.0.1:${PUERTO}/`);
      await paginaNavegador.waitForSelector("[data-chat]:not([hidden])");
      const paso1 = await paginaNavegador.evaluate(() => {
        const caja = document.querySelector("[data-chat]");
        const rect = caja?.getBoundingClientRect();
        return {
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          left: rect?.left ?? 0,
          right: rect?.right ?? 0,
          width: rect?.width ?? 0,
        };
      });
      assert.equal(paso1.scrollWidth, paso1.clientWidth, `${ancho}px paso 1`);
      assert.ok(Math.abs(paso1.left - (paso1.clientWidth - paso1.right)) <= 2, `${ancho}px centrado`);
      assert.ok(paso1.width <= 720, `${ancho}px ancho máximo`);
      const axe1 = await new AxeBuilder({ page: paginaNavegador }).analyze();
      assert.deepEqual(
        axe1.violations.map((item) => item.id),
        [],
        `${ancho}px paso 1`,
      );

      await paginaNavegador.getByRole("button", { name: "Iniciar charla" }).click();
      await paginaNavegador.waitForSelector("#chat-mensaje:not([disabled])");
      const paso2 = await paginaNavegador.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      assert.equal(paso2.scrollWidth, paso2.clientWidth, `${ancho}px paso 2`);
      const axe2 = await new AxeBuilder({ page: paginaNavegador }).analyze();
      assert.deepEqual(
        axe2.violations.map((item) => item.id),
        [],
        `${ancho}px paso 2`,
      );
    }
  });
});
