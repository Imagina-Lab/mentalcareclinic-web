import { chromium } from "playwright-core";
import { chromeEjecutable, servir } from "./servir.mjs";

const puerto = 8792;
const servidor = await servir("dist", puerto);
const navegador = await chromium.launch({
  executablePath: await chromeEjecutable(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const fallas = [];
const paginas = ["/", "/estancia-residencial", "/consulta-externa", "/avisodeprivacidad", "/donaciones"];
const vistas = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];

try {
  for (const vista of vistas) {
    for (const ruta of paginas) {
      const contexto = await navegador.newContext({ viewport: vista });
      const pagina = await contexto.newPage();
      await pagina.addInitScript(() => {
        window.__cls = 0;
        window.__clsFuentes = [];
        new PerformanceObserver((lista) => {
          for (const entrada of lista.getEntries()) {
            if (entrada.hadRecentInput) continue;
            window.__cls += entrada.value;
            for (const fuente of entrada.sources || []) {
              const nodo = fuente.node;
              window.__clsFuentes.push({
                value: entrada.value,
                node: nodo ? `${nodo.nodeName}.${String(nodo.className?.baseVal || nodo.className || "")}` : null,
                prev: fuente.previousRect,
                next: fuente.currentRect,
              });
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await pagina.goto(`http://127.0.0.1:${puerto}${ruta}`, { waitUntil: "networkidle" });
      await pagina.evaluate(() => document.fonts?.ready);
      const medida = await pagina.evaluate(() => {
        const h1 = document.querySelector("h1");
        const estilo = h1 ? getComputedStyle(h1) : null;
        const bloques = [...document.querySelectorAll(".cta-row, .chat-iniciar, .chat-form")]
          .filter((bloque) => bloque.getClientRects().length > 0 && getComputedStyle(bloque).display !== "none")
          .map((bloque) => {
            const caja = bloque.getBoundingClientRect();
            const seccion = bloque.closest("header, section, aside, .chat-caja, .chat-respaldo, .chat-apagado");
            return {
              debajo: seccion ? Math.round(seccion.getBoundingClientRect().bottom - caja.bottom) : -1,
            };
          });
        return {
          size: estilo?.fontSize ?? "",
          align: estilo?.textAlign ?? "",
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          cls: window.__cls ?? 0,
          fuentes: window.__clsFuentes ?? [],
          bloques,
          separaciones: [...document.querySelectorAll(".cta-row")]
            .filter((fila) => fila.getClientRects().length > 0)
            .map((fila) => {
              const bloque = fila.closest(".cta-block");
              const siguiente = fila.nextElementSibling || (bloque && bloque.nextElementSibling);
              if (!siguiente) return null;
              const arriba = fila.getBoundingClientRect();
              const abajo = siguiente.getBoundingClientRect();
              return Math.round((abajo.top - arriba.bottom) * 10) / 10;
            })
            .filter((valor) => valor != null),
        };
      });
      const clave = `${ruta} ${vista.width}`;
      if (ruta === "/donaciones") {
        if (medida.align !== "left" && medida.align !== "start") {
          fallas.push(`${clave}: h1 de donaciones align ${medida.align}`);
        }
      } else if (medida.align !== "center") fallas.push(`${clave}: h1 align ${medida.align}`);
      if (medida.overflow !== 0) fallas.push(`${clave}: desborde ${medida.overflow}`);
      if (medida.cls !== 0) {
        fallas.push(`${clave}: CLS ${medida.cls} ${JSON.stringify(medida.fuentes)}`);
      }
      for (const separacion of medida.separaciones) {
        if (separacion < 18) fallas.push(`${clave}: .cta-row a ${separacion}px del elemento siguiente`);
      }
      if (ruta === "/avisodeprivacidad") {
        const aviso = await pagina.evaluate(() => {
          const encabezado = document.querySelector("header.pagina-encabezado h1");
          const texto = document.body.innerText;
          return {
            encabezado: Boolean(encabezado),
            align: encabezado ? getComputedStyle(encabezado).textAlign : "",
            fecha: texto.includes("Última actualización: 30 de diciembre de 2026"),
            formularios: texto.includes("Este sitio no tiene formularios de registro de pacientes, contacto ni expediente clínico. Los únicos formularios del sitio son la suscripción voluntaria al boletín mensual en la sección «Publicaciones» (apartado 2.2) y el de donaciones en la sección «Donaciones» (apartado 2.3)."),
            marcadores: ["[BORRADOR", "[VERIFICAR", "[POR CONFIRMAR", "[REVISAR", "[PENDIENTE", "TODO-PUBLICAR"].filter((marcador) =>
              texto.includes(marcador),
            ),
          };
        });
        if (!aviso.encabezado || aviso.align !== "center") fallas.push(`${clave}: encabezado del aviso sin centrar`);
        if (!aviso.fecha) fallas.push(`${clave}: falta la fecha v0.4`);
        if (!aviso.formularios) fallas.push(`${clave}: falta la frase de canales sin formularios`);
        if (aviso.marcadores.length) fallas.push(`${clave}: marcadores ${aviso.marcadores.join(", ")}`);
      }
      for (const bloque of medida.bloques) {
        if (bloque.debajo < 12) fallas.push(`${clave}: botones a ${bloque.debajo}px del borde`);
      }
      await contexto.close();
    }
  }
} finally {
  await navegador.close();
  await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
}

if (fallas.length) {
  console.error(`Cabeceras (${fallas.length}):`);
  for (const falla of fallas) console.error(`- ${falla}`);
  process.exit(1);
}
console.log("Cabeceras centradas, sin desborde, CLS 0 y con respiro bajo los botones.");
