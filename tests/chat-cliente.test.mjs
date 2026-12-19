import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright-core";
import { manejarChat } from "../server/chat/manejar.mjs";
import { chromeEjecutable } from "../scripts/servir.mjs";

const APERTURA =
  "Hola. Soy el asistente informativo de MentalCareClinic. ¿Le gustaría que platiquemos sobre Estancia Residencial o Consulta Externa?";

function pagina() {
  return `<!doctype html>
<html lang="es">
  <body>
    <div data-chat hidden>
      <div class="chat-mensajes" data-chat-historial>
        <div class="chat-mensaje chat-mensaje--asistente" data-chat-saludo data-chat-paso="1"><p>${APERTURA}</p></div>
        <div class="chat-mensaje chat-mensaje--asistente" data-chat-saludo data-chat-paso="2" hidden>
          <p>Este es un asistente informativo automatizado; no sustituye la atención médica ni psicológica.</p>
          <p>Por favor, no comparta datos médicos, síntomas, diagnósticos ni datos de otras personas.</p>
          <p>En caso de emergencia, llame al 911 o a la Línea de la Vida (800 911 2000).</p>
          <p>Consulte el <a href="/avisodeprivacidad">Aviso de privacidad</a>.</p>
          <p>¿Con qué nombre de pila puedo dirigirme a usted?</p>
        </div>
        <p class="chat-iniciar"><button type="button" data-chat-iniciar>Iniciar charla</button></p>
      </div>
      <form data-chat-form hidden>
        <textarea id="chat-mensaje" disabled></textarea>
        <button type="submit" disabled>Enviar</button>
      </form>
      <p data-chat-estado hidden></p>
    </div>
    <div data-chat-respaldo>Respaldo</div>
    <script type="module" src="/chat-inicio.js"></script>
  </body>
</html>`;
}

async function abrirChat(paginaNavegador) {
  await paginaNavegador.click("[data-chat-iniciar]");
  await paginaNavegador.waitForSelector("#chat-mensaje:not([disabled])");
}

test("el cliente envía turnos 1 y 2 a manejarChat sin el saludo ni el mensaje actual", async () => {
  const script = await readFile(new URL("../src/scripts/chat.js", import.meta.url));
  const cuerpos = [];
  const estados = [];
  const servidor = createServer(async (req, res) => {
    if (req.url === "/chat-inicio.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(script);
      return;
    }
    if (req.url === "/api/chat" && req.method === "POST") {
      const trozos = [];
      for await (const trozo of req) trozos.push(trozo);
      const cuerpo = Buffer.concat(trozos);
      cuerpos.push(JSON.parse(cuerpo.toString("utf8")));
      const respuesta = await manejarChat(
        new Request("https://app.mentalcareclinic.com/api/chat", {
          method: "POST",
          headers: {
            host: "app.mentalcareclinic.com",
            origin: "https://app.mentalcareclinic.com",
            "content-type": "application/json",
            "sec-fetch-site": "same-origin",
          },
          body: cuerpo,
        }),
        {
          env: { CHAT_ENABLED: "true", OPENAI_API_KEY: "clave-de-prueba" },
          fetchImpl: async () =>
            new Response(JSON.stringify({ status: "completed", output_text: "Puede escribirnos por WhatsApp." }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          registrar() {},
        },
      );
      estados.push(respuesta.status);
      res.writeHead(respuesta.status, { "content-type": "application/json; charset=utf-8" });
      res.end(Buffer.from(await respuesta.arrayBuffer()));
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(pagina());
  });
  await new Promise((resolve) => servidor.listen(8796, "127.0.0.1", resolve));
  const navegador = await chromium.launch({
    executablePath: await chromeEjecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    const paginaNavegador = await navegador.newPage();
    await paginaNavegador.goto("http://127.0.0.1:8796/");
    await paginaNavegador.waitForSelector("[data-chat]:not([hidden])");
    assert.equal(await paginaNavegador.locator("[data-chat-respaldo]").isHidden(), true);
    assert.equal(await paginaNavegador.locator("#chat-mensaje").isDisabled(), true);
    assert.equal(await paginaNavegador.locator("[data-chat-form]").isHidden(), true);
    await abrirChat(paginaNavegador);
    await paginaNavegador.fill("#chat-mensaje", "Quiero información general.");
    await paginaNavegador.click("button[type='submit']");
    await paginaNavegador.waitForFunction(() => document.querySelectorAll(".chat-mensaje--asistente").length === 3);
    await paginaNavegador.fill("#chat-mensaje", "¿Dónde están ubicados?");
    await paginaNavegador.click("button[type='submit']");
    await paginaNavegador.waitForFunction(() => document.querySelectorAll(".chat-mensaje--asistente").length === 4);

    assert.deepEqual(estados, [200, 200]);
    assert.equal(cuerpos.length, 2);
    assert.deepEqual(cuerpos[0], { mensaje: "Quiero información general.", historial: [], turno: 1 });
    assert.equal(cuerpos[1].turno, 2);
    assert.equal(cuerpos[1].mensaje, "¿Dónde están ubicados?");
    assert.deepEqual(
      cuerpos[1].historial.map((item) => item.rol),
      ["usuario", "asistente"],
    );
    assert.equal(cuerpos[1].historial.some((item) => item.texto.includes("emergencia")), false);
    assert.equal(
      cuerpos[1].historial.some((item) => item.texto.includes("asistente informativo")),
      false,
    );
    const estado = await paginaNavegador.locator("[data-chat-estado]").textContent();
    assert.equal(estado, "");
  } finally {
    await navegador.close();
    await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
  }
});
