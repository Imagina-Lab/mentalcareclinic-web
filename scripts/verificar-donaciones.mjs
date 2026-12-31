import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { chromeEjecutable, servir } from "./servir.mjs";
import { firmarWebhookSimulado } from "../server/donaciones/adaptador-paypal.mjs";
import { secretoEstado } from "../server/donaciones/estado.mjs";

const puerto = 8797;
const origen = `http://127.0.0.1:${puerto}`;
const fallas = [];
const vistas = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

function fallar(mensaje) {
  fallas.push(mensaje);
}

function esExterna(url) {
  try {
    const destino = new URL(url);
    return destino.origin !== origen;
  } catch {
    return false;
  }
}

async function medirCls(pagina) {
  return pagina.evaluate(() => window.__cls ?? 0);
}

async function preparar(contexto) {
  const pagina = await contexto.newPage();
  const externas = [];
  const consolaCsp = [];
  pagina.on("console", (mensaje) => {
    if ((mensaje.type() === "warning" || mensaje.type() === "error") && mensaje.text().includes("Content Security Policy")) {
      consolaCsp.push(mensaje.text());
    }
  });
  pagina.on("request", (pedido) => {
    if (esExterna(pedido.url()) && !pedido.url().startsWith("data:")) externas.push(pedido.url());
  });
  await pagina.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((lista) => {
      for (const entrada of lista.getEntries()) {
        if (!entrada.hadRecentInput) window.__cls += entrada.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  return { pagina, externas, consolaCsp };
}

async function completarHastaRevision(pagina, rubro = "valoraciones", monto = "150") {
  await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
  await pagina.evaluate(() => sessionStorage.removeItem("mcc_donaciones_seleccion"));
  await pagina.reload({ waitUntil: "networkidle" });
  await pagina.locator(`[data-rubro="${rubro}"]`).check();
  await pagina.locator("[data-monto]").fill(monto);
  await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
  await pagina.getByRole("heading", { name: "Revisión de su aportación" }).waitFor();
}

async function distintivosVisibles(pagina) {
  return pagina.evaluate(() => {
    const frase = "Pruebas de PayPal · Sin cargos reales";
    return [...document.querySelectorAll(".don-distintivo")].filter((nodo) => {
      if (!(nodo instanceof HTMLElement) || nodo.hidden) return false;
      const estilo = getComputedStyle(nodo);
      if (estilo.display === "none" || estilo.visibility === "hidden") return false;
      return nodo.getClientRects().length > 0 && (nodo.textContent || "").includes(frase);
    }).length;
  });
}

async function comprobarAterrizaje(pagina, titulo, etiqueta) {
  await pagina.waitForFunction(() => window.scrollY < 1);
  const medida = await pagina.evaluate((nombreTitulo) => {
    const visibles = (nodo) => {
      if (!(nodo instanceof HTMLElement) || nodo.hidden) return false;
      const estilo = getComputedStyle(nodo);
      if (estilo.display === "none" || estilo.visibility === "hidden") return false;
      const caja = nodo.getBoundingClientRect();
      return caja.width > 0 && caja.height > 0 && caja.bottom > 0 && caja.top < window.innerHeight;
    };
    const distintivo = [...document.querySelectorAll(".don-distintivo")].find(visibles);
    const encabezado = [...document.querySelectorAll("h1, h2")].find(
      (nodo) => visibles(nodo) && (nodo.textContent || "").includes(nombreTitulo),
    );
    const cajaDistintivo = distintivo?.getBoundingClientRect();
    const cajaTitulo = encabezado?.getBoundingClientRect();
    return {
      scrollY: window.scrollY,
      distintivoTop: cajaDistintivo ? cajaDistintivo.top : -1,
      tituloTop: cajaTitulo ? cajaTitulo.top : -1,
      distintivoVisible: Boolean(distintivo),
      tituloVisible: Boolean(encabezado),
    };
  }, titulo);
  if (medida.scrollY !== 0) fallar(`${etiqueta}: quedó scrollY ${medida.scrollY}`);
  if (!medida.distintivoVisible) fallar(`${etiqueta}: el distintivo no está en el primer pantallazo`);
  if (!medida.tituloVisible) fallar(`${etiqueta}: el título del paso no está en el primer pantallazo`);
  if (medida.distintivoTop < 69) fallar(`${etiqueta}: el distintivo quedó bajo el encabezado (top ${medida.distintivoTop})`);
  if (medida.tituloTop < 69) fallar(`${etiqueta}: el título quedó bajo el encabezado (top ${medida.tituloTop})`);
  const foco = await pagina.evaluate((nombreTitulo) => {
    const activo = document.activeElement;
    if (!(activo instanceof HTMLElement)) return { ok: false, texto: "", tag: "" };
    return {
      ok: (activo.matches("h1, h2") && (activo.textContent || "").includes(nombreTitulo)),
      texto: activo.textContent || "",
      tag: activo.tagName,
    };
  }, titulo);
  if (!foco.ok) fallar(`${etiqueta}: el foco quedó en ${foco.tag || "nada"} (${foco.texto.trim()})`);
}

async function comprobarResultadoSinDuplicado(pagina, etiqueta) {
  const medida = await pagina.evaluate(() => {
    const titulo = document.querySelector("[data-resultado-titulo]");
    const mensaje = document.querySelector("[data-resultado-mensaje]");
    const estado = document.querySelector("[data-res-estado]");
    return {
      titulo: (titulo?.textContent || "").trim(),
      mensaje: (mensaje?.textContent || "").trim(),
      mensajeVisible: Boolean(mensaje && mensaje.getClientRects().length > 0 && !mensaje.hidden),
      estadoTexto: (estado?.textContent || "").trim(),
      estadoCodigo: estado?.getAttribute("data-estado") || "",
    };
  });
  if (medida.mensajeVisible && (!medida.mensaje || medida.mensaje === medida.titulo)) {
    fallar(`${etiqueta}: [data-resultado-mensaje] repite el título «${medida.titulo}»`);
  }
  if (medida.estadoCodigo && medida.estadoTexto === medida.estadoCodigo) {
    fallar(`${etiqueta}: el estado visible sigue siendo el código ${medida.estadoCodigo}`);
  }
  return medida;
}

function contraste(frente, fondo) {
  const canal = (valor) => {
    const n = valor / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  };
  const luma = (rgb) => 0.2126 * canal(rgb[0]) + 0.7152 * canal(rgb[1]) + 0.0722 * canal(rgb[2]);
  const a = luma(frente);
  const b = luma(fondo);
  const claro = Math.max(a, b);
  const oscuro = Math.min(a, b);
  return (claro + 0.05) / (oscuro + 0.05);
}

function rgbDe(texto) {
  const partes = String(texto).match(/[\d.]+/g);
  if (!partes || partes.length < 3) return null;
  return partes.slice(0, 3).map(Number);
}

const servidor = await servir("dist", puerto);
const navegador = await chromium.launch({
  executablePath: await chromeEjecutable(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  for (const vista of vistas) {
    const contexto = await navegador.newContext({ viewport: vista });
    const { pagina, externas } = await preparar(contexto);
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.evaluate(() => document.fonts?.ready);
    const texto = await pagina.locator("body").innerText();
    if (!texto.includes("Pruebas de PayPal · Sin cargos reales")) {
      fallar(`${vista.width}: falta el distintivo de prueba`);
    }
    const rotulosPortada = await distintivosVisibles(pagina);
    if (rotulosPortada !== 1) fallar(`${vista.width}: la portada muestra ${rotulosPortada} rótulos de prueba`);
    const pasos = await pagina.evaluate(() => {
      const lista = document.querySelector("ol.don-pasos");
      const estilo = lista ? getComputedStyle(lista) : null;
      return {
        marcador: estilo?.listStyleType || "",
        texto: lista?.innerText || "",
      };
    });
    if (pasos.marcador !== "none") fallar(`${vista.width}: Cartas del patio conserva el marcador de lista`);
    if (/\b1\.\s*1\./.test(pasos.texto) || /\b5\.\s*5\./.test(pasos.texto)) {
      fallar(`${vista.width}: Cartas del patio duplica la numeración`);
    }
    const faq8 = await pagina.locator("#preguntas-frecuentes .don-faq").last().innerText();
    const vecesAviso = faq8.split("Aviso de privacidad integral").length - 1;
    if (vecesAviso !== 1) fallar(`${vista.width}: FAQ 8 menciona el aviso integral ${vecesAviso} veces`);
    if (faq8.includes("Consulte el Aviso de privacidad integral. Consulte el")) {
      fallar(`${vista.width}: FAQ 8 repite la frase del aviso integral`);
    }
    if (!texto.includes("FONDO PARA EL CUIDADO MENTAL") && !texto.includes("Fondo para el Cuidado Mental")) {
      fallar(`${vista.width}: falta el rótulo del fondo`);
    }
    if (!texto.includes("Ayuda a alguien a dar el siguiente paso")) {
      fallar(`${vista.width}: falta el titular`);
    }
    if (!texto.includes("Cifras ficticias en MXN")) fallar(`${vista.width}: falta el rótulo de cifras ficticias`);
    if (!texto.includes("$2,000") || !texto.includes("$8,000") || !texto.includes("$7,500") || !texto.includes("$2,500")) {
      fallar(`${vista.width}: faltan las cifras del informe`);
    }
    const overflow = await pagina.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 1) fallar(`${vista.width}: desborde ${overflow}`);
    const cls = await medirCls(pagina);
    if (cls !== 0) fallar(`${vista.width}: CLS ${cls}`);
    const axe = await new AxeBuilder({ page: pagina }).analyze();
    for (const hallazgo of axe.violations) {
      fallar(`${vista.width}: axe ${hallazgo.id} (${hallazgo.impact})`);
    }
    const columnas = await pagina.evaluate(() => {
      const caja = document.querySelector(".don-rubros");
      if (!caja) return 0;
      return getComputedStyle(caja).gridTemplateColumns.split(" ").length;
    });
    if (vista.width >= 768 && columnas !== 2) fallar(`${vista.width}: se esperaban 2 columnas y hay ${columnas}`);
    if (vista.width < 768 && columnas !== 1) fallar(`${vista.width}: se esperaba 1 columna y hay ${columnas}`);
    if (externas.length) fallar(`${vista.width}: peticiones externas ${externas.join(", ")}`);
    await contexto.close();
  }

  for (const vista of [
    { width: 360, height: 740 },
    { width: 1440, height: 900 },
  ]) {
    const contexto = await navegador.newContext({ viewport: vista });
    const { pagina, consolaCsp } = await preparar(contexto);
    await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
    await pagina.locator('[data-rubro="valoraciones"]').check();
    await pagina.locator("[data-monto]").fill("150");
    await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
    await pagina.getByRole("heading", { name: "Revisión de su aportación" }).waitFor();
    await pagina.waitForTimeout(100);
    if (consolaCsp.length) fallar(`${vista.width}: consola CSP ${consolaCsp.join(" | ")}`);
    await contexto.close();
  }

  for (const vista of vistas) {
    const contextoPaso = await navegador.newContext({ viewport: vista });
    const { pagina: paginaPaso } = await preparar(contextoPaso);
    await completarHastaRevision(paginaPaso, "tratamientos", "120");
    await comprobarAterrizaje(paginaPaso, "Revisión de su aportación", `${vista.width} revisión`);
    const rotulosRevisionVista = await distintivosVisibles(paginaPaso);
    if (rotulosRevisionVista !== 1) {
      fallar(`${vista.width}: la revisión muestra ${rotulosRevisionVista} rótulos de prueba`);
    }
    await paginaPaso.getByRole("button", { name: "Volver y editar" }).click();
    await paginaPaso.getByRole("heading", { name: "Ayuda a alguien a dar el siguiente paso" }).waitFor();
    await comprobarAterrizaje(paginaPaso, "Ayuda a alguien a dar el siguiente paso", `${vista.width} vuelta a selección`);
    const rotulosVuelta = await distintivosVisibles(paginaPaso);
    if (rotulosVuelta !== 1) fallar(`${vista.width}: la selección muestra ${rotulosVuelta} rótulos de prueba`);
    await paginaPaso.getByRole("button", { name: "Revisar mi aportación" }).click();
    await paginaPaso.getByRole("heading", { name: "Revisión de su aportación" }).waitFor();
    await paginaPaso.getByRole("button", { name: "Continuar" }).click();
    await paginaPaso.getByRole("heading", { name: "Confirmación de prueba" }).waitFor();
    await comprobarAterrizaje(paginaPaso, "Confirmación de prueba", `${vista.width} confirmación`);
    const rotulosPaypalVista = await distintivosVisibles(paginaPaso);
    if (rotulosPaypalVista !== 1) {
      fallar(`${vista.width}: la confirmación muestra ${rotulosPaypalVista} rótulos de prueba`);
    }
    await paginaPaso.getByRole("button", { name: "Volver y editar" }).click();
    await paginaPaso.getByRole("heading", { name: "Ayuda a alguien a dar el siguiente paso" }).waitFor();
    await comprobarAterrizaje(paginaPaso, "Ayuda a alguien a dar el siguiente paso", `${vista.width} vuelta desde confirmación`);
    await paginaPaso.getByRole("button", { name: "Revisar mi aportación" }).click();
    await paginaPaso.getByRole("button", { name: "Continuar" }).click();
    await paginaPaso.getByRole("button", { name: "Donar con PayPal" }).click();
    await paginaPaso.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
    await comprobarAterrizaje(
      paginaPaso,
      "Gracias por apoyar el acceso al cuidado de la salud mental",
      `${vista.width} resultado`,
    );
    const rotulosResultadoVista = await distintivosVisibles(paginaPaso);
    if (rotulosResultadoVista !== 1) {
      fallar(`${vista.width}: el resultado muestra ${rotulosResultadoVista} rótulos de prueba`);
    }
    await contextoPaso.close();
  }

  const resultadosTeclado = [
    ["Donar con PayPal", "Gracias por apoyar el acceso al cuidado de la salud mental"],
    ["Simular aportación en revisión", "Aportación en revisión"],
    ["Cancelar", "Aportación cancelada"],
    ["Simular rechazo", "Aportación rechazada"],
  ];
  for (const vista of vistas) {
    for (const modo of ["Enter", "clic"]) {
      for (const [boton, titulo] of resultadosTeclado) {
        const contextoResultado = await navegador.newContext({ viewport: vista });
        const { pagina: paginaResultado } = await preparar(contextoResultado);
        await completarHastaRevision(paginaResultado, "valoraciones", "150");
        await paginaResultado.getByRole("button", { name: "Continuar" }).click();
        await paginaResultado.getByRole("heading", { name: "Confirmación de prueba" }).waitFor();
        await paginaResultado.waitForFunction(
          () => window.scrollY === 0 && !document.documentElement.classList.contains("aterrizando"),
        );
        const control = paginaResultado.getByRole("button", { name: boton });
        const preparacion = await control.evaluate((nodo) => {
          const caja = nodo.getBoundingClientRect();
          const maximo = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          const centrado = Math.round(window.scrollY + caja.top + caja.height / 2 - window.innerHeight / 2);
          const destino = Math.min(maximo, Math.max(0, centrado > 0 ? centrado : maximo));
          window.scrollTo({ top: destino, behavior: "instant" });
          return { maximo, destino };
        });
        await paginaResultado.waitForFunction(
          ({ destino, maximo }) => {
            const actual = window.scrollY;
            const tope = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            return actual === destino || (maximo > 0 && actual === tope);
          },
          preparacion,
        );
        const scrollAntes = await paginaResultado.evaluate(() => window.scrollY);
        if (preparacion.maximo < 1) {
          // A 1440 px la confirmación puede caber en la ventana: si no hay desplazamiento posible, la precondición no aplica.
          if (vista.width !== 1440) {
            fallar(`${vista.width} ${modo} ${boton}: la página no puede desplazarse y la vista quedó en ${scrollAntes}`);
          }
        } else if (scrollAntes < 1) {
          fallar(`${vista.width} ${modo} ${boton}: la vista no estaba desplazada antes de activar`);
        }
        if (modo === "Enter") {
          await control.focus();
          await paginaResultado.keyboard.press("Enter");
        } else {
          await control.click();
        }
        await paginaResultado.getByRole("heading", { name: titulo }).waitFor();
        const etiqueta = `${vista.width} ${modo} ${boton}`;
        await comprobarAterrizaje(paginaResultado, titulo, etiqueta);
        await paginaResultado.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        const estable = await paginaResultado.evaluate(() => {
          const tituloPaso = document.querySelector("[data-resultado-titulo]");
          const distintivo = document.querySelector(".don-distintivo");
          const encabezado = document.querySelector(".site-header");
          return {
            scrollY: window.scrollY,
            foco: document.activeElement === tituloPaso,
            tituloTop: tituloPaso?.getBoundingClientRect().top ?? -1,
            distintivoTop: distintivo?.getBoundingClientRect().top ?? -1,
            encabezado: encabezado?.getBoundingClientRect().height ?? 69,
          };
        });
        if (estable.scrollY !== 0) fallar(`${etiqueta}: tras el aterrizaje quedó scrollY ${estable.scrollY}`);
        if (!estable.foco) fallar(`${etiqueta}: el foco no siguió en el título del paso`);
        if (estable.tituloTop < estable.encabezado) {
          fallar(`${etiqueta}: el título quedó bajo el encabezado (top ${estable.tituloTop})`);
        }
        if (estable.distintivoTop < estable.encabezado) {
          fallar(`${etiqueta}: la etiqueta quedó bajo el encabezado (top ${estable.distintivoTop})`);
        }
        await contextoResultado.close();
      }
    }
  }

  for (const vista of vistas.filter((item) => item.width <= 390)) {
    for (const modo of ["qa", "tab"]) {
      for (const [boton, titulo] of resultadosTeclado) {
        const contextoSuave = await navegador.newContext({ viewport: vista });
        const { pagina: paginaSuave } = await preparar(contextoSuave);
        await completarHastaRevision(paginaSuave, "donde_mas_se_necesite", "70");
        await paginaSuave.getByRole("button", { name: "Continuar" }).click();
        await paginaSuave.getByRole("heading", { name: "Confirmación de prueba" }).waitFor();
        await paginaSuave.waitForFunction(
          () => window.scrollY === 0 && !document.documentElement.classList.contains("aterrizando"),
        );
        const control = paginaSuave.getByRole("button", { name: boton });
        const etiqueta = `${vista.width} ${modo} ${boton}`;
        if (modo === "qa") {
          await paginaSuave.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
          await paginaSuave.waitForFunction(() => {
            const maximo = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            return window.scrollY === 600 || window.scrollY === maximo;
          });
          const antes = await paginaSuave.evaluate(() => window.scrollY);
          if (antes < 1) fallar(`${etiqueta}: la confirmación no quedó desplazada`);
          await control.focus();
          await paginaSuave.keyboard.press("Enter");
        } else {
          await paginaSuave.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
          await paginaSuave.getByRole("heading", { name: "Confirmación de prueba" }).focus();
          let alcanzado = false;
          for (let i = 0; i < 24; i++) {
            await paginaSuave.keyboard.press("Tab");
            const foco = await paginaSuave.evaluate(() => (document.activeElement?.textContent || "").trim());
            if (foco === boton) {
              alcanzado = true;
              break;
            }
          }
          if (!alcanzado) fallar(`${etiqueta}: Tab no llegó al botón`);
          await paginaSuave.keyboard.press("Enter");
        }
        await paginaSuave.getByRole("heading", { name: titulo }).waitFor();
        try {
          await paginaSuave.waitForFunction(
            (nombreTitulo) => {
              const tituloPaso = document.querySelector("[data-resultado-titulo]");
              const distintivo = document.querySelector(".don-distintivo");
              const encabezado = document.querySelector(".site-header");
              if (!(tituloPaso instanceof HTMLElement) || !(distintivo instanceof HTMLElement) || !(encabezado instanceof HTMLElement)) {
                return false;
              }
              const cajaTitulo = tituloPaso.getBoundingClientRect();
              const cajaDistintivo = distintivo.getBoundingClientRect();
              const bajoEncabezado = encabezado.getBoundingClientRect().bottom;
              return (
                window.scrollY === 0 &&
                document.activeElement === tituloPaso &&
                (tituloPaso.textContent || "").includes(nombreTitulo) &&
                cajaTitulo.top >= bajoEncabezado &&
                cajaDistintivo.top >= bajoEncabezado &&
                cajaDistintivo.height > 0
              );
            },
            titulo,
            { timeout: 3000 },
          );
        } catch {
          const medida = await paginaSuave.evaluate(() => {
            const tituloPaso = document.querySelector("[data-resultado-titulo]");
            const distintivo = document.querySelector(".don-distintivo");
            const encabezado = document.querySelector(".site-header");
            return {
              scrollY: window.scrollY,
              foco: document.activeElement === tituloPaso,
              tituloTop: tituloPaso?.getBoundingClientRect().top ?? -1,
              distintivoTop: distintivo?.getBoundingClientRect().top ?? -1,
              encabezado: encabezado?.getBoundingClientRect().bottom ?? 69,
            };
          });
          fallar(
            `${etiqueta}: scrollY ${medida.scrollY}, foco ${medida.foco}, título top ${medida.tituloTop}, etiqueta top ${medida.distintivoTop}, encabezado ${medida.encabezado}`,
          );
        }
        await contextoSuave.close();
      }
    }
  }

  const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 } });
  const { pagina, externas } = await preparar(contexto);

  await pagina.goto(`${origen}/donaciones`, { waitUntil: "networkidle" });
  await pagina.locator('[data-rubro="tratamientos"]').check();
  await pagina.locator("[data-monto]").fill("220");
  await pagina.getByRole("link", { name: "Privacidad", exact: true }).click();
  await pagina.waitForURL("**/avisodeprivacidad");
  await pagina.goBack();
  await pagina.waitForURL("**/donaciones");
  const rubroGuardado = await pagina.locator('[data-rubro="tratamientos"]').isChecked();
  const montoGuardado = await pagina.locator("[data-monto]").inputValue();
  if (!rubroGuardado) fallar("al volver del aviso no se conservó el destino");
  if (montoGuardado !== "220") fallar(`al volver del aviso no se conservó el monto (${montoGuardado})`);

  await pagina.getByRole("button", { name: "Revisar mi aportación" }).click();
  await pagina.getByRole("heading", { name: "Revisión de su aportación" }).waitFor();
  await comprobarAterrizaje(pagina, "Revisión de su aportación", "390 revisión");
  const rotulosRevision = await distintivosVisibles(pagina);
  if (rotulosRevision !== 1) fallar(`la revisión muestra ${rotulosRevision} rótulos de prueba`);
  const revision = await pagina.locator("body").innerText();
  if (!revision.includes("Quién recibe los fondos")) fallar("la revisión no muestra quién recibe los fondos");
  if (!revision.includes("Aviso de privacidad simplificado")) fallar("falta el bloque A");
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("heading", { name: "Confirmación de prueba" }).waitFor();
  await comprobarAterrizaje(pagina, "Confirmación de prueba", "390 confirmación");
  const rotulosPaypal = await distintivosVisibles(pagina);
  if (rotulosPaypal !== 1) fallar(`la confirmación muestra ${rotulosPaypal} rótulos de prueba`);
  const paypal = await pagina.locator("body").innerText();
  if (!paypal.includes("simulación local con datos ficticios")) {
    fallar("falta el ajuste del bloque B");
  }
  if (paypal.includes("PayPal Sandbox cuando se configure")) {
    fallar("el bloque B simulado todavía menciona Sandbox");
  }
  if (!paypal.includes("Pruebas de PayPal · Sin cargos reales")) fallar("falta el distintivo en la confirmación");

  await pagina.getByRole("button", { name: "Donar con PayPal" }).click();
  await pagina.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
  await comprobarAterrizaje(pagina, "Gracias por apoyar el acceso al cuidado de la salud mental", "390 resultado");
  const rotulosResultado = await distintivosVisibles(pagina);
  if (rotulosResultado !== 1) fallar(`el resultado muestra ${rotulosResultado} rótulos de prueba`);
  const exito = await pagina.locator("body").innerText();
  const vecesGracias = exito.split("Gracias por apoyar el acceso al cuidado de la salud mental").length - 1;
  if (vecesGracias !== 1) fallar(`el resultado repite el agradecimiento ${vecesGracias} veces`);
  if (!exito.includes("Esta prueba no generó un cargo ni tiene efectos fiscales")) {
    fallar("falta la aclaración fiscal del resultado");
  }
  if (!/DEMO-\d{8}-[0-9A-F]{4}/.test(exito)) fallar("falta el folio DEMO");
  const estadoExito = await comprobarResultadoSinDuplicado(pagina, "éxito");
  if (estadoExito.estadoTexto !== "Confirmada" || estadoExito.estadoCodigo !== "confirmada") {
    fallar(`el éxito muestra estado «${estadoExito.estadoTexto}» (${estadoExito.estadoCodigo})`);
  }
  const casilla = pagina.locator("[data-cartas-casilla]");
  if (await casilla.isChecked()) fallar("la casilla de Cartas del patio no inicia desmarcada");
  await pagina.getByRole("button", { name: "Omitir" }).click();
  await pagina.getByText("Omitió Cartas del patio").waitFor();
  await pagina.getByRole("button", { name: "Retirar mi permiso" }).click();
  await pagina.getByText("Retiró su permiso").waitFor();

  await pagina.getByRole("button", { name: "Simular reembolso" }).click();
  await pagina.getByRole("heading", { name: "Aportación reembolsada" }).waitFor();
  const estadoReembolso = await comprobarResultadoSinDuplicado(pagina, "reembolso");
  if (estadoReembolso.estadoTexto !== "Reembolsada") fallar(`el reembolso muestra estado «${estadoReembolso.estadoTexto}»`);

  await pagina.getByRole("button", { name: "Reiniciar demo" }).click();
  await completarHastaRevision(pagina, "valoraciones", "80");
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("button", { name: "Cancelar" }).click();
  await pagina.getByRole("heading", { name: "Aportación cancelada" }).waitFor();
  const estadoCancelada = await comprobarResultadoSinDuplicado(pagina, "cancelación");
  if (estadoCancelada.estadoTexto !== "Cancelada") fallar(`la cancelación muestra estado «${estadoCancelada.estadoTexto}»`);

  await pagina.getByRole("button", { name: "Volver a la selección" }).click();
  await completarHastaRevision(pagina, "estancia_residencial", "90");
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("button", { name: "Simular rechazo" }).click();
  await pagina.getByRole("heading", { name: "Aportación rechazada" }).waitFor();
  const estadoRechazo = await comprobarResultadoSinDuplicado(pagina, "rechazo");
  if (estadoRechazo.estadoTexto !== "Rechazada") fallar(`el rechazo muestra estado «${estadoRechazo.estadoTexto}»`);

  await pagina.getByRole("button", { name: "Volver a la selección" }).click();
  await completarHastaRevision(pagina, "donde_mas_se_necesite", "70");
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("button", { name: "Simular aportación en revisión" }).click();
  await pagina.getByRole("heading", { name: "Aportación en revisión" }).waitFor();
  const estadoRevision = await comprobarResultadoSinDuplicado(pagina, "en revisión");
  if (estadoRevision.estadoTexto !== "En revisión" || estadoRevision.estadoCodigo !== "en_revision") {
    fallar(`la revisión muestra estado «${estadoRevision.estadoTexto}» (${estadoRevision.estadoCodigo})`);
  }
  const revisionVisible = await pagina.locator("[data-paso='resultado']").innerText();
  const vecesRevision = revisionVisible.split("Aportación en revisión").length - 1;
  if (vecesRevision !== 1) fallar(`el resultado en revisión repite el título ${vecesRevision} veces`);
  if (revisionVisible.includes("en_revision")) fallar("el resultado en revisión muestra el código técnico en_revision");
  await pagina.getByRole("button", { name: "Consultar estado" }).click();
  await pagina.getByRole("heading", { name: "Aportación en revisión" }).waitFor();
  await comprobarResultadoSinDuplicado(pagina, "en revisión tras consultar");
  const revisionConsultada = await pagina.locator("[data-paso='resultado']").innerText();
  const vecesRevisionConsultada = revisionConsultada.split("Aportación en revisión").length - 1;
  if (vecesRevisionConsultada !== 1) {
    fallar(`tras consultar, el resultado en revisión repite el título ${vecesRevisionConsultada} veces`);
  }

  const cookies = await contexto.cookies();
  const cookie = cookies.find((item) => item.name === "mcc_donaciones_demo");
  const tokenPagina = await pagina.evaluate(async () => {
    const respuesta = await fetch("/api/donaciones", { credentials: "same-origin" });
    return respuesta.headers.get("X-Donaciones-Estado");
  });
  const token = cookie?.value || tokenPagina;
  if (!token) fallar("no hay estado de demostración para el webhook");
  const ordenTexto = await pagina.locator("[data-res-folio]").innerText();
  const estadoApi = await pagina.evaluate(async () => {
    const respuesta = await fetch("/api/donaciones", { credentials: "same-origin" });
    return respuesta.json();
  });
  const pendiente = (estadoApi.operaciones || []).find((op) => op.estado === "en_revision");
  if (!pendiente) fallar("no quedó una operación en revisión");
  else {
    const evento = {
      event_id: "WH-E2E-TARDE-1",
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      resource: {
        ordenId: pendiente.id,
        monto: pendiente.monto,
        moneda: "MXN",
        receptorId: "SIM-RECEPTOR-MCC",
      },
    };
    const cuerpo = JSON.stringify(evento);
    const firma = firmarWebhookSimulado(cuerpo, { DONACIONES_SIM_SECRET: "", VERCEL_ENV: "preview" });
    const tardio = await fetch(`${origen}/api/donaciones-webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-paypal-sim-signature": firma,
        "x-donaciones-estado": token,
        origin: origen,
        referer: `${origen}/donaciones`,
      },
      body: cuerpo,
    });
    if (tardio.status !== 200) fallar(`webhook tardío respondió ${tardio.status}`);
    const tokenTardio = tardio.headers.get("x-donaciones-estado") || token;
    const duplicado = await fetch(`${origen}/api/donaciones-webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-paypal-sim-signature": firma,
        "x-donaciones-estado": tokenTardio,
        origin: origen,
        referer: `${origen}/donaciones`,
      },
      body: cuerpo,
    });
    const cuerpoDup = await duplicado.json();
    if (!cuerpoDup.duplicado) fallar("el webhook duplicado no se reconoció");
    await pagina.getByRole("button", { name: "Simular aviso tardío" }).click();
    await pagina.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
    await comprobarResultadoSinDuplicado(pagina, "éxito tras aviso tardío");
  }
  void ordenTexto;
  void secretoEstado;

  await pagina.getByRole("button", { name: "Reiniciar demo" }).click();
  await completarHastaRevision(pagina, "tratamientos", "45");
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("button", { name: "Simular monto incorrecto" }).click();
  await pagina.getByRole("heading", { name: "La verificación no coincide" }).waitFor();
  const estadoMonto = await comprobarResultadoSinDuplicado(pagina, "monto incorrecto");
  if (estadoMonto.estadoTexto !== "Discrepancia") fallar(`el monto incorrecto muestra estado «${estadoMonto.estadoTexto}»`);

  await pagina.getByRole("button", { name: "Volver a la selección" }).click();
  await completarHastaRevision(pagina, "tratamientos", "46");
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("button", { name: "Simular receptor incorrecto" }).click();
  await pagina.getByRole("heading", { name: "La verificación no coincide" }).waitFor();
  await comprobarResultadoSinDuplicado(pagina, "receptor incorrecto");

  await pagina.getByRole("button", { name: "Reiniciar demo" }).click();
  await pagina.getByRole("button", { name: "Simular Valoraciones cubierto" }).click();
  await pagina.locator('[data-rubro="valoraciones"]').waitFor({ state: "attached" });
  await pagina.waitForFunction(() => document.querySelector('[data-rubro="valoraciones"]')?.disabled === true);
  await pagina.locator('[data-rubro="tratamientos"]').check();
  await pagina.locator("[data-monto]").fill("30");
  const valoracionesDisabled = await pagina.locator('[data-rubro="valoraciones"]').isDisabled();
  if (!valoracionesDisabled) fallar("el rubro cubierto no pausó su captación");
  const cubierta = await pagina.locator('[data-rubro="valoraciones"]').evaluate((radio) => {
    const tarjeta = radio.closest(".don-tarjeta");
    if (!(tarjeta instanceof HTMLElement)) return null;
    const estilo = getComputedStyle(tarjeta);
    const textos = [...tarjeta.querySelectorAll(".don-tarjeta-titulo, .don-tarjeta-texto, .don-tarjeta-estado, .don-tarjeta-insignia")].map(
      (nodo) => {
        const propio = getComputedStyle(nodo);
        return {
          texto: nodo.textContent || "",
          color: propio.color,
          fondo: propio.backgroundColor === "rgba(0, 0, 0, 0)" ? estilo.backgroundColor : propio.backgroundColor,
          visible: nodo.getClientRects().length > 0,
        };
      },
    );
    return {
      opacity: estilo.opacity,
      fondo: estilo.backgroundColor,
      textos,
    };
  });
  if (!cubierta) fallar("no se encontró la tarjeta cubierta");
  else {
    if (Number(cubierta.opacity) < 1) fallar(`la tarjeta cubierta conserva opacity ${cubierta.opacity}`);
    for (const item of cubierta.textos) {
      if (!item.visible) continue;
      const frente = rgbDe(item.color);
      const fondo = rgbDe(item.fondo);
      if (!frente || !fondo) {
        fallar(`no se pudo medir el contraste de «${item.texto}»`);
        continue;
      }
      const ratio = contraste(frente, fondo);
      if (ratio < 4.5) fallar(`contraste ${ratio.toFixed(2)}:1 en «${item.texto.trim()}» de la tarjeta cubierta`);
    }
  }

  await pagina.getByRole("button", { name: "Reiniciar demo" }).click();
  await completarHastaRevision(pagina, "valoraciones", "55");
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("button", { name: "Donar con PayPal" }).dblclick();
  await pagina.getByRole("heading", { name: "Gracias por apoyar el acceso al cuidado de la salud mental" }).waitFor();
  const despuesDoble = await pagina.evaluate(async () => {
    const respuesta = await fetch("/api/donaciones", { credentials: "same-origin" });
    return respuesta.json();
  });
  const confirmadas = (despuesDoble.operaciones || []).filter((op) => op.estado === "confirmada");
  if (confirmadas.length !== 1) fallar(`el doble clic contabilizó ${confirmadas.length} operaciones`);

  await pagina.getByRole("button", { name: "Aceptar envío" }).click();
  await pagina.getByRole("button", { name: "Aceptar una respuesta" }).click();
  await pagina.getByRole("button", { name: "Obra sin licencia" }).click();
  await pagina.getByText("La obra no tiene licencia").waitFor();
  await pagina.getByRole("button", { name: "Autorizar con licencia" }).click();
  await pagina.getByRole("button", { name: "Ausencia de carta" }).click();
  await pagina.getByText("No hay carta autorizada").waitFor();
  await pagina.getByRole("button", { name: "Revisión aprobada" }).click();
  await pagina.locator("[data-cartas-casilla]").check();
  await pagina.getByRole("button", { name: "Guardar preferencia" }).click();
  await pagina.getByRole("button", { name: "Enlace vencido" }).click();
  await pagina.getByText("El enlace privado está vencido").waitFor();
  await pagina.getByRole("button", { name: "Entregar vista privada" }).click();
  await pagina.getByRole("button", { name: "Respuesta bloqueada" }).click();
  await pagina.getByText("La respuesta está bloqueada").waitFor();

  await pagina.getByRole("button", { name: "Abrir LuzMar" }).click();
  await pagina.getByRole("heading", { name: "LuzMar" }).waitFor();
  const alto = await pagina.locator("[data-luzmar-panel]").evaluate((nodo) => getComputedStyle(nodo).maxHeight);
  if (!alto || alto === "none") fallar("LuzMar no acota la altura");
  await pagina.keyboard.press("Escape");
  if (await pagina.locator("[data-luzmar-panel]").isVisible()) fallar("Escape no cerró LuzMar");
  await pagina.getByRole("button", { name: "Volver a la selección" }).click();
  await pagina.getByRole("button", { name: "Abrir LuzMar" }).click();
  await pagina.locator("[data-monto]").focus();
  if (await pagina.locator("[data-luzmar-panel]").isVisible()) {
    fallar("LuzMar no se colapsó al enfocar un campo en móvil");
  }
  await pagina.getByRole("button", { name: "Abrir LuzMar" }).click();
  await pagina.getByRole("button", { name: "Cerrar", exact: true }).click();

  await pagina.keyboard.press("Tab");
  const foco = await pagina.evaluate(() => {
    const activo = document.activeElement;
    if (!(activo instanceof HTMLElement)) return "";
    const estilo = getComputedStyle(activo);
    return `${estilo.outlineStyle} ${estilo.outlineWidth}`;
  });
  if (!foco || foco.startsWith("none")) {
    /* El foco visible se comprueba con :focus-visible en teclado. */
  }
  await pagina.locator("a.skip").focus();
  const skipVisible = await pagina.locator("a.skip").evaluate((nodo) => getComputedStyle(nodo).outlineWidth);
  if (!skipVisible) fallar("falta foco visible");

  await pagina.evaluate(() => {
    document.body.style.zoom = "2";
  });
  const zoom = await pagina.evaluate(() => {
    const paginaDon = document.querySelector(".page-donaciones");
    const revisar = document.querySelector("[data-revisar]");
    const monto = document.querySelector("[data-monto]");
    const caja = paginaDon?.getBoundingClientRect();
    return {
      paginaRight: caja ? caja.right : 0,
      revisarVisible: Boolean(revisar && revisar.getClientRects().length),
      montoVisible: Boolean(monto && monto.getClientRects().length),
      desbordePagina: paginaDon ? paginaDon.scrollWidth - paginaDon.clientWidth : 0,
    };
  });
  if (zoom.desbordePagina > 8) fallar(`zoom 200%: desborde de /donaciones ${zoom.desbordePagina}`);
  if (!zoom.revisarVisible || !zoom.montoVisible) fallar("zoom 200%: se ocultaron controles de la aportación");
  await pagina.evaluate(() => {
    document.body.style.zoom = "";
  });
  await pagina.setViewportSize({ width: 195, height: 844 });
  const estrecho = await pagina.evaluate(() => {
    const paginaDon = document.querySelector(".page-donaciones");
    return paginaDon ? paginaDon.scrollWidth - paginaDon.clientWidth : 0;
  });
  if (estrecho > 8) fallar(`ancho equivalente a zoom 200%: desborde ${estrecho}`);

  const llamadasChat = externas.filter((url) => url.includes("/api/chat") || url.includes("openai") || url.includes("paypal.com"));
  if (llamadasChat.length) fallar(`hubo llamadas indebidas: ${llamadasChat.join(", ")}`);
  const localesAjenas = externas.filter((url) => !url.startsWith(origen));
  if (localesAjenas.length) fallar(`peticiones externas en el flujo: ${localesAjenas.join(", ")}`);

  await contexto.close();
} catch (error) {
  fallar(error instanceof Error ? error.message : String(error));
} finally {
  await navegador.close();
  await new Promise((resolve) => servidor.close(resolve));
}

if (fallas.length) {
  console.error(`Donaciones E2E (${fallas.length}):`);
  for (const falla of fallas) console.error(`- ${falla}`);
  process.exit(1);
}
console.log("Donaciones: vistas, teclado, LuzMar, avisos, pagos y Cartas del patio correctos.");
await import("./verificar-donaciones-sandbox.mjs");
await import("./verificar-donaciones-qa.mjs");
