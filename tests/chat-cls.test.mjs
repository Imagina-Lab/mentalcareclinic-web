import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright-core";
import { chromeEjecutable } from "../scripts/servir.mjs";
import { chatUi, saludoApertura } from "../src/content/chat.mjs";

const PUERTO = 8803;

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
      <div class="page">
        <header class="wrap inicio-encabezado"><h1>Clínica para la Salud Mental en Tuxtla Gutiérrez, Chiapas ¡Porque la salud es un bien mayor!</h1></header>
        <section class="wrap block chat" aria-labelledby="chat-titulo">
          <h2 id="chat-titulo" class="sr-only">Asistente informativo</h2>
          <div class="chat-caja" data-chat data-max-turnos="12">
            <div class="chat-mensajes chat-historial" data-chat-historial aria-live="polite">
              <div class="chat-mensaje chat-mensaje--asistente" data-chat-saludo data-chat-paso="1">
                <p>${saludoApertura}</p>
              </div>
              <p class="chat-iniciar">
                <button class="btn btn-primary" type="button" data-chat-iniciar>${chatUi.iniciar}</button>
              </p>
            </div>
            <form class="chat-form" data-chat-form hidden>
              <label for="chat-mensaje">${chatUi.etiquetaCampo}</label>
              <textarea id="chat-mensaje" disabled></textarea>
              <button class="btn btn-primary" type="submit" disabled>${chatUi.enviar}</button>
            </form>
          </div>
          <noscript>
            <div class="chat-apagado chat-respaldo" data-chat-respaldo>
              <p>Estancia Residencial: 961 100 3707. Consulta Externa: puede agendar al 961 369 2795.</p>
              <p>Consulte el <a href="/avisodeprivacidad">Aviso de privacidad</a>.</p>
            </div>
          </noscript>
        </section>
        <section class="wrap block" id="instalaciones"><h2>Instalaciones</h2><p>Fotos de la casa.</p></section>
      </div>
    </main>
    <script type="module" src="/chat-inicio.js"></script>
  </body>
</html>`;
}

test("Paso 1 compacto y CLS 0 en la carga inicial del chat", async () => {
  const [script, tokens, global] = await Promise.all([
    readFile(new URL("../src/scripts/chat.js", import.meta.url)),
    readFile(new URL("../src/styles/tokens.css", import.meta.url)),
    readFile(new URL("../src/styles/global.css", import.meta.url)),
  ]);
  const servidor = createServer((req, res) => {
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
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(pagina());
  });
  await new Promise((resolve) => servidor.listen(PUERTO, "127.0.0.1", resolve));
  const navegador = await chromium.launch({
    executablePath: await chromeEjecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    for (const vista of [
      { width: 375, height: 667 },
      { width: 1280, height: 800 },
    ]) {
      const contexto = await navegador.newContext({ viewport: vista });
      const paginaNavegador = await contexto.newPage();
      await paginaNavegador.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((lista) => {
          for (const entrada of lista.getEntries()) {
            if (!entrada.hadRecentInput) window.__cls += entrada.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await paginaNavegador.goto(`http://127.0.0.1:${PUERTO}/`, { waitUntil: "networkidle" });
      await paginaNavegador.waitForSelector("[data-chat-iniciar]");
      const medida = await paginaNavegador.evaluate(() => {
        const lista = document.querySelector("[data-chat-historial]");
        return {
          cls: window.__cls ?? 0,
          alto: lista?.getBoundingClientRect().height ?? 0,
          overflowY: lista ? getComputedStyle(lista).overflowY : "",
        };
      });
      assert.equal(medida.overflowY, "visible", `${vista.width}: Paso 1 overflow`);
      assert.ok(medida.alto < 280, `${vista.width}: Paso 1 mide ${medida.alto}`);
      assert.equal(medida.cls, 0, `${vista.width}: CLS ${medida.cls}`);
      await contexto.close();
    }
  } finally {
    await navegador.close();
    await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
  }
});
