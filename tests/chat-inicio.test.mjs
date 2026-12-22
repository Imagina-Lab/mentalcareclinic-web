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
        <div class="chat-caja" data-chat data-max-turnos="12">
          <div class="chat-mensajes chat-historial" data-chat-historial aria-live="polite">
            <div class="chat-mensaje chat-mensaje--asistente" data-chat-saludo data-chat-paso="1">
              <p>${saludoApertura}</p>
            </div>
            <div class="chat-mensaje chat-mensaje--asistente" data-chat-saludo data-chat-paso="2" hidden>
              <p>
                ${advertenciasChat.avisoAntes}<a href="tel:911" aria-label="Llame al 911">911</a>${advertenciasChat.emergenciaEntre}<a href="tel:8009112000" aria-label="Llame al 800 911 2000">800 911 2000</a>${advertenciasChat.emergenciaDespues}<a href="/avisodeprivacidad">${advertenciasChat.privacidadEnlace}</a>${advertenciasChat.privacidadDespues}
              </p>
              <p>
                ${advertenciasChat.residencialAntes}<a href="${advertenciasChat.whatsappResidencial}" target="_blank" rel="noopener noreferrer">${advertenciasChat.residencialNumero}</a>${advertenciasChat.residencialDespues}${advertenciasChat.consultaAntes}<a href="${advertenciasChat.whatsappConsulta}" target="_blank" rel="noopener noreferrer">${advertenciasChat.consultaNumero}</a>${advertenciasChat.consultaDespues}
              </p>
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
        <noscript>
          <div class="chat-apagado chat-respaldo" data-chat-respaldo>
            <p>Estancia Residencial: 961 100 3707. Consulta Externa: puede agendar al 961 369 2795.</p>
            <p>Consulte el <a href="/avisodeprivacidad">Aviso de privacidad</a>.</p>
          </div>
        </noscript>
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
    await paginaNavegador.waitForSelector("[data-chat-iniciar]");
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
    await paginaNavegador.waitForSelector("[data-chat-iniciar]");
    await paginaNavegador.getByRole("button", { name: "Iniciar charla" }).click();
    await paginaNavegador.waitForSelector("[data-chat-paso='2']:not([hidden])");
    assert.equal(await paginaNavegador.locator("[data-chat-iniciar]").isHidden(), true);
    assert.equal(await paginaNavegador.locator("[data-chat-paso='1']").isHidden(), true);
    const aviso = await paginaNavegador.locator("[data-chat-paso='2']").innerText();
    for (const punto of [
      "Este es un asistente virtual; no sustituye la atención médica ni psicológica.",
      "Por favor, no comparta datos médicos ni datos personales.",
      "911",
      "800 911 2000",
      "Aviso de privacidad",
      "961 100 3707",
      "961 369 2795",
    ]) {
      assert.equal(aviso.includes(punto), true, punto);
    }
    assert.equal(aviso.includes("nombre de pila"), false);
    assert.equal(await paginaNavegador.locator("[data-chat-paso='2'] a[href='/avisodeprivacidad']").count(), 1);
    assert.equal(await paginaNavegador.locator("[data-chat-paso='2'] a[href='https://wa.me/529611003707']").count(), 1);
    assert.equal(await paginaNavegador.locator("[data-chat-paso='2'] a[href='https://wa.me/529613692795']").count(), 1);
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
    assert.ok(scroll.height >= 290 && scroll.height <= 380);
    assert.equal(scroll.scrollTop, 0);
    const compacto = await paginaNavegador.locator("[data-chat-paso='2']").evaluate((nodo) => {
      const estilo = getComputedStyle(nodo);
      const parrafo = nodo.querySelector("p");
      return {
        paddingTop: Number.parseFloat(estilo.paddingTop),
        paddingRight: Number.parseFloat(estilo.paddingRight),
        fontSize: Number.parseFloat(estilo.fontSize),
        lineHeight: Number.parseFloat(estilo.lineHeight) / Number.parseFloat(estilo.fontSize),
        marginBottom: parrafo ? Number.parseFloat(getComputedStyle(parrafo).marginBottom) : -1,
      };
    });
    assert.ok(compacto.paddingTop >= 9.4 && compacto.paddingTop <= 9.8, `padding ${compacto.paddingTop}`);
    assert.ok(compacto.paddingRight >= 11 && compacto.paddingRight <= 11.4, `padding ${compacto.paddingRight}`);
    assert.ok(compacto.fontSize >= 13.6 && compacto.fontSize <= 14, `tamaño ${compacto.fontSize}`);
    assert.ok(Math.abs(compacto.lineHeight - 1.4) < 0.02, `line-height ${compacto.lineHeight}`);
    assert.ok(compacto.marginBottom >= 5.6 && compacto.marginBottom <= 7.2, `párrafo ${compacto.marginBottom}`);
    const visibles = await paginaNavegador.evaluate(() => {
      const historial = document.querySelector("[data-chat-historial]");
      const paso2 = document.querySelector("[data-chat-paso='2']");
      const caja = historial.getBoundingClientRect();
      const primera = paso2.querySelector("p")?.getBoundingClientRect();
      return {
        estado: document.querySelector("[data-chat]")?.getAttribute("data-chat-paso-actual"),
        arriba: Boolean(primera && primera.top >= caja.top - 1 && primera.top < caja.bottom && primera.bottom <= caja.bottom + 1),
        recorteSuperior: Boolean(primera && primera.top < caja.top - 1),
      };
    });
    assert.equal(visibles.estado, "2");
    assert.equal(visibles.arriba, true);
    assert.equal(visibles.recorteSuperior, false);
  });
});

test("el contenedor de mensajes no hace crecer la página y baja al último mensaje", async () => {
  await conPagina(async (paginaNavegador) => {
    await paginaNavegador.setViewportSize({ width: 1280, height: 800 });
    await paginaNavegador.goto(`http://127.0.0.1:${PUERTO}/`);
    await paginaNavegador.waitForSelector("[data-chat-iniciar]");
    await paginaNavegador.getByRole("button", { name: "Iniciar charla" }).click();
    await paginaNavegador.waitForSelector("#chat-mensaje:not([disabled])");
    const alturaInicial = await paginaNavegador.evaluate(() => document.documentElement.scrollHeight);
    const cajaInicial = await paginaNavegador.locator("[data-chat]").evaluate((nodo) => nodo.getBoundingClientRect().height);
    for (let i = 1; i <= 6; i += 1) {
      await paginaNavegador.fill("#chat-mensaje", `Mensaje de prueba ${i} con texto suficiente para ocupar varias líneas en el historial.`);
      await paginaNavegador.click("button[type='submit']");
      await paginaNavegador.waitForFunction(
        (n) => document.querySelectorAll(".chat-mensaje--asistente:not([data-chat-saludo])").length === n,
        i,
      );
      assert.equal(await paginaNavegador.evaluate(() => document.activeElement?.id), "chat-mensaje");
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

test("Paso 1 es compacto y el Paso 2 muestra el inicio de las advertencias", async () => {
  await conPagina(async (paginaNavegador) => {
    for (const vista of [
      { width: 320, height: 568 },
      { width: 320, height: 700 },
      { width: 360, height: 740 },
      { width: 375, height: 667 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 768, height: 900 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
    ]) {
      await paginaNavegador.setViewportSize(vista);
      await paginaNavegador.goto(`http://127.0.0.1:${PUERTO}/`);
      await paginaNavegador.waitForSelector("[data-chat-iniciar]");
      if (vista.width === 375 || vista.width === 1280) {
        const paso1 = await paginaNavegador.locator("[data-chat-historial]").evaluate((nodo) => ({
          height: getComputedStyle(nodo).height,
          overflowY: getComputedStyle(nodo).overflowY,
          medida: nodo.getBoundingClientRect().height,
        }));
        assert.equal(paso1.overflowY, "visible", `${vista.width}: Paso 1 overflow`);
        assert.ok(paso1.medida < 280, `${vista.width}: Paso 1 mide ${paso1.medida}`);
      }
      const paginaAntes = await paginaNavegador.evaluate(() => window.scrollY);
      await paginaNavegador.getByRole("button", { name: "Iniciar charla" }).click();
      await paginaNavegador.waitForSelector("[data-chat-paso='2']:not([hidden])");
      const paso2 = await paginaNavegador.evaluate(() => {
        const lista = document.querySelector("[data-chat-historial]");
        const aviso = document.querySelector("[data-chat-paso='2']");
        const caja = lista.getBoundingClientRect();
        const primera = aviso.querySelector("p").getBoundingClientRect();
        return {
          scrollY: window.scrollY,
          foco: document.activeElement?.id ?? "",
          overflowY: getComputedStyle(lista).overflowY,
          alto: lista.getBoundingClientRect().height,
          primeraVisible: primera.top >= caja.top - 1 && primera.bottom <= caja.bottom + 1,
          sinRecorte: primera.top >= caja.top - 1,
          texto: aviso.querySelector("p").textContent ?? "",
        };
      });
      assert.equal(paso2.scrollY, paginaAntes, `${vista.width}: la página exterior no debe moverse`);
      assert.equal(paso2.foco, "chat-mensaje", `${vista.width}: foco`);
      assert.equal(paso2.overflowY, "auto", `${vista.width}: overflow Paso 2`);
      if (vista.width <= 340) {
        assert.ok(paso2.alto >= 410 && paso2.alto <= 450, `${vista.width}: altura fija ${paso2.alto}`);
      } else if (vista.width <= 420) {
        assert.ok(paso2.alto >= 290 && paso2.alto <= 380, `${vista.width}: altura fija ${paso2.alto}`);
      } else {
        assert.ok(paso2.alto >= 340 && paso2.alto <= 440, `${vista.width}: altura fija ${paso2.alto}`);
      }
      assert.equal(await paginaNavegador.locator("[data-chat-paso='1']").isHidden(), true, `${vista.width}: Paso 1 oculto`);
      assert.equal(paso2.sinRecorte, true, `${vista.width}: recorte superior`);
      assert.equal(paso2.primeraVisible, true, `${vista.width}: primera advertencia`);
      assert.equal(paso2.texto.includes("Este es un asistente virtual"), true);
      const obligatorias = await paginaNavegador.evaluate(() => {
        const lista = document.querySelector("[data-chat-historial]");
        const paso2 = document.querySelector("[data-chat-paso='2']");
        const caja = lista.getBoundingClientRect();
        const dentro = (nodo) => {
          const rect = nodo?.getBoundingClientRect();
          return Boolean(rect && rect.top >= caja.top - 1 && rect.bottom <= caja.bottom + 1);
        };
        const parrafos = [...paso2.querySelectorAll("p")];
        const enlaces = [...paso2.querySelectorAll("a")];
        return {
          parrafos: parrafos.length === 2 && parrafos.every(dentro),
          enlaces: enlaces.length === 5 && enlaces.every(dentro),
          scrollTop: lista.scrollTop,
        };
      });
      assert.equal(obligatorias.parrafos, true, `${vista.width}: los 2 párrafos del Paso 2 deben caber`);
      assert.equal(obligatorias.enlaces, true, `${vista.width}: los enlaces del Paso 2 deben caber`);
      assert.equal(obligatorias.scrollTop, 0, `${vista.width}: scroll interno`);
      if (
        (vista.width === 360 && vista.height === 740) ||
        (vista.width === 375 && vista.height === 812) ||
        (vista.width === 390 && vista.height === 844)
      ) {
        const enviar = await paginaNavegador.evaluate(() => {
          const boton = document.querySelector("[data-chat-form] button[type='submit']");
          return boton ? boton.getBoundingClientRect().bottom : Number.POSITIVE_INFINITY;
        });
        assert.ok(enviar <= vista.height, `${vista.width}: Enviar queda en ${enviar} > ${vista.height}`);
      }
      if (vista.width <= 420) {
        const compacto = await paginaNavegador.locator("[data-chat-paso='2']").evaluate((nodo) => {
          const estilo = getComputedStyle(nodo);
          const parrafo = nodo.querySelector("p");
          return {
            paddingTop: Number.parseFloat(estilo.paddingTop),
            fontSize: Number.parseFloat(estilo.fontSize),
            lineHeight: Number.parseFloat(estilo.lineHeight) / Number.parseFloat(estilo.fontSize),
            marginBottom: parrafo ? Number.parseFloat(getComputedStyle(parrafo).marginBottom) : -1,
          };
        });
        assert.ok(compacto.paddingTop >= 9.4 && compacto.paddingTop <= 9.8, `${vista.width}: padding ${compacto.paddingTop}`);
        assert.ok(compacto.fontSize >= 13.6 && compacto.fontSize <= 14, `${vista.width}: tamaño ${compacto.fontSize}`);
        assert.ok(Math.abs(compacto.lineHeight - 1.4) < 0.02, `${vista.width}: line-height ${compacto.lineHeight}`);
        assert.ok(compacto.marginBottom >= 5.6 && compacto.marginBottom <= 7.2, `${vista.width}: párrafo ${compacto.marginBottom}`);
      }
    }
  });
});

test("sin JavaScript se oculta el chat y se ve el respaldo", async () => {
  const [tokens, global] = await Promise.all([
    readFile(new URL("../src/styles/tokens.css", import.meta.url)),
    readFile(new URL("../src/styles/global.css", import.meta.url)),
  ]);
  const servidor = createServer((req, res) => {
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
  await new Promise((resolve) => servidor.listen(8802, "127.0.0.1", resolve));
  const navegador = await chromium.launch({
    executablePath: await chromeEjecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const contexto = await navegador.newContext({ javaScriptEnabled: false });
  try {
    const paginaNavegador = await contexto.newPage();
    await paginaNavegador.goto("http://127.0.0.1:8802/");
    assert.equal(await paginaNavegador.locator(".chat-caja").isHidden(), true);
    const respaldo = await paginaNavegador.locator("[data-chat-respaldo]").innerText();
    assert.equal(respaldo.includes("961 100 3707"), true);
    assert.equal(respaldo.includes("961 369 2795"), true);
    assert.equal(await paginaNavegador.locator("[data-chat-respaldo] a[href='/avisodeprivacidad']").count(), 1);
  } finally {
    await contexto.close();
    await navegador.close();
    await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
  }
});

test("el chat queda centrado, sin desborde horizontal, y axe no reporta violaciones", async () => {
  await conPagina(async (paginaNavegador) => {
    for (const ancho of [375, 390, 768, 1280, 1440]) {
      await paginaNavegador.setViewportSize({ width: ancho, height: 900 });
      await paginaNavegador.goto(`http://127.0.0.1:${PUERTO}/`);
      await paginaNavegador.waitForSelector("[data-chat-iniciar]");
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
