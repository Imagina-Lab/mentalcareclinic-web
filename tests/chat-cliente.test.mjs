import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright-core";
import { manejarChat } from "../server/chat/manejar.mjs";
import { chromeEjecutable } from "../scripts/servir.mjs";

const SALUDO =
  "Hola. Soy el asistente virtual automatizado de MentalCareClinic. En caso de emergencia, llame al 911.";

function pagina() {
  return `<!doctype html>
<html lang="es">
  <body>
    <div data-chat>
      <div data-chat-historial>
        <div class="chat-mensaje chat-mensaje--asistente" data-chat-saludo><p>${SALUDO}</p></div>
      </div>
      <form data-chat-form>
        <textarea id="chat-mensaje"></textarea>
        <button type="submit">Enviar</button>
      </form>
      <p data-chat-estado hidden></p>
    </div>
    <script type="module" src="/chat-inicio.js"></script>
  </body>
</html>`;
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
    await paginaNavegador.fill("#chat-mensaje", "Quiero información general.");
    await paginaNavegador.click("button[type='submit']");
    await paginaNavegador.waitForFunction(() => document.querySelectorAll(".chat-mensaje--asistente").length === 2);
    await paginaNavegador.fill("#chat-mensaje", "¿Dónde están ubicados?");
    await paginaNavegador.click("button[type='submit']");
    await paginaNavegador.waitForFunction(() => document.querySelectorAll(".chat-mensaje--asistente").length === 3);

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
    const estado = await paginaNavegador.locator("[data-chat-estado]").textContent();
    assert.equal(estado, "");
  } finally {
    await navegador.close();
    await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
  }
});
