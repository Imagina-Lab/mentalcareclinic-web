import { chromium } from "playwright-core";
import { chromeEjecutable, servir } from "./servir.mjs";

const puerto = 8793;
const servidor = await servir("dist", puerto);
const navegador = await chromium.launch({
  executablePath: await chromeEjecutable(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const fallas = [];
const vistas = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];
const alts = [
  "Fachada blanca de la residencia con marcos terracota y una mesa bajo la sombrilla.",
  "Consultorio con sofá gris, lámpara de pie y escritorio de madera.",
  "Cama individual con cabecera de metal junto a una ventana con vista a los árboles.",
];

function contraste(a, b) {
  const canal = (valor) => {
    const c = valor / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = ([r, g, b]) => 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
  const claro = Math.max(lum(a), lum(b));
  const oscuro = Math.min(lum(a), lum(b));
  return (claro + 0.05) / (oscuro + 0.05);
}

try {
  for (const vista of vistas) {
    for (const ruta of ["/", "/estancia-residencial", "/consulta-externa"]) {
      const contexto = await navegador.newContext({ viewport: vista });
      const pagina = await contexto.newPage();
      const errores = [];
      pagina.on("pageerror", (error) => errores.push(error.message));
      pagina.on("console", (mensaje) => {
        if (mensaje.type() === "error") errores.push(mensaje.text());
      });
      await pagina.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((lista) => {
          for (const entrada of lista.getEntries()) {
            if (!entrada.hadRecentInput) window.__cls += entrada.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await pagina.goto(`http://127.0.0.1:${puerto}${ruta}`, { waitUntil: "networkidle" });
      await pagina.evaluate(() => document.fonts?.ready);
      const clave = `${ruta} ${vista.width}`;
      const base = await pagina.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        cls: window.__cls ?? 0,
        patio: document.querySelectorAll('img[src*="mcc-patio"]').length,
        inicio: document.querySelector('main img')?.getAttribute("src") ?? "",
        chat: Boolean(document.querySelector("[data-chat], [data-chat-respaldo]")),
      }));
      if (base.overflow !== 0) fallas.push(`${clave}: desborde ${base.overflow}`);
      if (base.cls !== 0) fallas.push(`${clave}: CLS ${base.cls}`);
      if (errores.length) fallas.push(`${clave}: ${errores.join(" | ")}`);

      if (ruta === "/") {
        if (base.patio !== 0) fallas.push(`${clave}: mcc-patio no debe aparecer en Inicio`);
        if (!base.chat) fallas.push(`${clave}: falta LuzMar o su respaldo`);
        const galeriaInicio = await pagina.evaluate(async () => {
          const imgs = [...document.querySelectorAll("#instalaciones .gallery--instalaciones img")];
          for (const img of imgs) {
            img.scrollIntoView();
            if (img.decode) await img.decode();
          }
          return imgs.map((img) => ({
            src: img.getAttribute("src"),
            srcset: img.getAttribute("srcset"),
            alt: img.getAttribute("alt"),
            lazy: img.getAttribute("loading"),
            width: img.getAttribute("width"),
            height: img.getAttribute("height"),
            natural: img.naturalWidth,
            caja: img.getBoundingClientRect(),
          }));
        });
        if (galeriaInicio.length !== 3) fallas.push(`${clave}: Inicio tiene ${galeriaInicio.length} tarjetas`);
        galeriaInicio.forEach((img, indice) => {
          const nombre = ["fachada", "consultorio", "dormitorio"][indice];
          if (img.alt !== alts[indice]) fallas.push(`${clave}: alt de Inicio ${indice + 1}`);
          if (img.src !== `/instalaciones/mcc-${nombre}-800.webp`) fallas.push(`${clave}: src de Inicio ${img.src}`);
          if (!img.srcset.includes("480w") || !img.srcset.includes("800w") || !img.srcset.includes("1200w")) {
            fallas.push(`${clave}: srcset de Inicio ${nombre}`);
          }
          if (img.lazy !== "lazy" || img.width !== "800" || img.height !== "800") fallas.push(`${clave}: atributos de Inicio ${nombre}`);
          if (img.natural <= 0) fallas.push(`${clave}: ${nombre} de Inicio no cargó`);
          if (Math.abs(img.caja.width - img.caja.height) > 1) fallas.push(`${clave}: ${nombre} de Inicio no es cuadrada`);
        });
      }

      if (ruta === "/estancia-residencial" || ruta === "/consulta-externa") {
        const encabezado = await pagina.evaluate(async () => {
          const fondo = document.querySelector(".pagina-encabezado__fondo");
          if (fondo?.decode) await fondo.decode();
          const textos = [...document.querySelectorAll(".pagina-encabezado__contenido h1, .pagina-encabezado__contenido p, .pagina-encabezado__contenido a")];
          return {
            src: fondo?.getAttribute("src") ?? "",
            srcset: fondo?.getAttribute("srcset") ?? "",
            alt: fondo?.getAttribute("alt") ?? "",
            width: fondo?.getAttribute("width") ?? "",
            height: fondo?.getAttribute("height") ?? "",
            lazy: fondo?.getAttribute("loading"),
            natural: fondo?.naturalWidth ?? 0,
            h1: getComputedStyle(document.querySelector("h1")).fontSize,
            align: getComputedStyle(document.querySelector("h1")).textAlign,
            textos: textos.map((nodo) => {
              const estilo = getComputedStyle(nodo);
              return { color: estilo.color, size: estilo.fontSize };
            }),
          };
        });
        if (encabezado.lazy) fallas.push(`${clave}: el fondo del encabezado no debe ser lazy`);
        if (encabezado.natural <= 0) fallas.push(`${clave}: el fondo no cargó`);
        if (encabezado.align !== "center") fallas.push(`${clave}: h1 sin centrar`);
        const cajas = await pagina.evaluate(() => {
          const header = document.querySelector(".pagina-encabezado--panorama").getBoundingClientRect();
          return [...document.querySelectorAll(".pagina-encabezado__contenido h1, .pagina-encabezado__contenido p, .pagina-encabezado__contenido .eyebrow, .pagina-encabezado__contenido .btn")].map((nodo) => {
            const caja = nodo.getBoundingClientRect();
            return {
              color: getComputedStyle(nodo).color,
              fondoPropio: getComputedStyle(nodo).backgroundColor,
              boton: nodo.classList.contains("btn"),
              size: Number.parseFloat(getComputedStyle(nodo).fontSize),
              weight: Number.parseFloat(getComputedStyle(nodo).fontWeight),
              x: caja.left - header.left + caja.width / 2,
              y: caja.top - header.top + caja.height / 2,
            };
          });
        });
        await pagina.evaluate(() => {
          document.querySelector(".pagina-encabezado__contenido").style.visibility = "hidden";
        });
        const captura = await pagina.locator(".pagina-encabezado--panorama").screenshot();
        await pagina.evaluate(() => {
          document.querySelector(".pagina-encabezado__contenido").style.visibility = "";
        });
        const muestra = await pagina.evaluate(async ({ bytes, cajas: puntos }) => {
          const blob = new Blob([new Uint8Array(bytes)], { type: "image/png" });
          const bitmap = await createImageBitmap(blob);
          const lienzo = document.createElement("canvas");
          lienzo.width = bitmap.width;
          lienzo.height = bitmap.height;
          const ctx = lienzo.getContext("2d");
          ctx.drawImage(bitmap, 0, 0);
          const escalaX = bitmap.width / document.querySelector(".pagina-encabezado--panorama").getBoundingClientRect().width;
          const escalaY = bitmap.height / document.querySelector(".pagina-encabezado--panorama").getBoundingClientRect().height;
          const medidos = puntos.map((punto) => {
            const x = Math.min(bitmap.width - 1, Math.max(0, Math.round(punto.x * escalaX)));
            const y = Math.min(bitmap.height - 1, Math.max(0, Math.round(punto.y * escalaY)));
            const pixel = ctx.getImageData(x, y, 1, 1).data;
            return { fondo: [pixel[0], pixel[1], pixel[2]], color: punto.color, fondoPropio: punto.fondoPropio, boton: punto.boton, size: punto.size, weight: punto.weight };
          });
          const bordes = [
            [2, 2],
            [bitmap.width - 3, 2],
            [2, bitmap.height - 3],
            [bitmap.width - 3, bitmap.height - 3],
            [Math.round(bitmap.width / 2), 2],
            [Math.round(bitmap.width / 2), bitmap.height - 3],
          ].map(([x, y]) => {
            const pixel = ctx.getImageData(x, y, 1, 1).data;
            return (pixel[0] + pixel[1] + pixel[2]) / 3;
          });
          return { medidos, bordes };
        }, { bytes: [...captura], cajas });
        muestra.medidos = muestra.medidos;
        for (const punto of muestra.medidos) {
          const rgb = punto.color.match(/\d+/g).map(Number);
          const propio = punto.boton ? punto.fondoPropio.match(/\d+/g)?.map(Number) : null;
          const fondo = propio && propio.length >= 3 && (propio[3] ?? 1) > 0.8 ? propio.slice(0, 3) : punto.fondo;
          const ratio = contraste(rgb, fondo);
          const grande = punto.size >= 24 || (punto.size >= 18.66 && punto.weight >= 700);
          const minimo = grande ? 3 : 4.5;
          if (ratio < minimo) fallas.push(`${clave}: contraste ${ratio.toFixed(2)} bajo el texto del encabezado`);
        }
        const promedioBorde = muestra.bordes.reduce((suma, valor) => suma + valor, 0) / muestra.bordes.length;
        if (promedioBorde > 246) fallas.push(`${clave}: el velo lava la foto en los bordes (${promedioBorde.toFixed(1)})`);
      }

      if (ruta === "/estancia-residencial") {
        if (base.patio !== 1) fallas.push(`${clave}: mcc-patio aparece ${base.patio} veces`);
        const galeria = await pagina.evaluate(async (esperados) => {
          const imgs = [...document.querySelectorAll(".gallery--instalaciones img")];
          for (const img of imgs) {
            img.scrollIntoView();
            if (img.decode) await img.decode();
          }
          return imgs.map((img) => ({
            src: img.getAttribute("src"),
            srcset: img.getAttribute("srcset"),
            alt: img.getAttribute("alt"),
            lazy: img.getAttribute("loading"),
            width: img.getAttribute("width"),
            height: img.getAttribute("height"),
            natural: img.naturalWidth,
            caja: img.getBoundingClientRect(),
          }));
        }, alts);
        if (galeria.length !== 3) fallas.push(`${clave}: la galería tiene ${galeria.length} tarjetas`);
        galeria.forEach((img, indice) => {
          const nombre = ["fachada", "consultorio", "dormitorio"][indice];
          if (img.alt !== alts[indice]) fallas.push(`${clave}: alt ${indice + 1}`);
          if (img.src !== `/instalaciones/mcc-${nombre}-800.webp`) fallas.push(`${clave}: src ${img.src}`);
          if (!img.srcset.includes("480w") || !img.srcset.includes("800w") || !img.srcset.includes("1200w")) {
            fallas.push(`${clave}: srcset de ${nombre}`);
          }
          if (img.lazy !== "lazy") fallas.push(`${clave}: ${nombre} debe ser lazy`);
          if (img.width !== "800" || img.height !== "800") fallas.push(`${clave}: medidas de ${nombre}`);
          if (img.natural <= 0) fallas.push(`${clave}: ${nombre} no cargó`);
          if (Math.abs(img.caja.width - img.caja.height) > 1) fallas.push(`${clave}: ${nombre} no es cuadrada`);
        });
        const fondo = await pagina.evaluate(() => {
          const img = document.querySelector(".pagina-encabezado__fondo");
          return {
            alt: img.getAttribute("alt"),
            srcset: img.getAttribute("srcset"),
            width: img.getAttribute("width"),
            height: img.getAttribute("height"),
          };
        });
        if (fondo.alt !== "Patio de la estancia residencial con mesas, sombrillas y árboles junto a los edificios.") {
          fallas.push(`${clave}: alt de la portada`);
        }
        if (!fondo.srcset.includes("800w") || !fondo.srcset.includes("1600w")) fallas.push(`${clave}: srcset de mcc-patio`);
        if (fondo.width !== "1600" || fondo.height !== "900") fallas.push(`${clave}: medidas de mcc-patio`);
      }

      if (ruta === "/consulta-externa") {
        const fondo = await pagina.locator(".pagina-encabezado__fondo").getAttribute("src");
        const cuerpo = await pagina.locator("main img").evaluateAll((imgs) => imgs.map((img) => img.getAttribute("src")));
        if (!fondo?.includes("mcc-consultorio")) fallas.push(`${clave}: falta mcc-consultorio en el encabezado`);
        const foto = await pagina.locator("figure.gallery-foto--consultorio img").evaluate(async (img) => {
          img.scrollIntoView();
          if (img.decode) await img.decode();
          return {
            src: img.getAttribute("src"),
            srcset: img.getAttribute("srcset"),
            alt: img.getAttribute("alt"),
            lazy: img.getAttribute("loading"),
            natural: img.naturalWidth,
          };
        });
        if (foto.src !== "/instalaciones/mcc-consultorio-800.webp") fallas.push(`${clave}: foto del cuerpo ${foto.src}`);
        if (!foto.srcset.includes("480w") || !foto.srcset.includes("1200w")) fallas.push(`${clave}: srcset del cuerpo`);
        if (foto.alt !== "Consultorio con sofá gris, lámpara de pie y escritorio de madera.") fallas.push(`${clave}: alt del cuerpo`);
        if (foto.lazy !== "lazy" || foto.natural <= 0) fallas.push(`${clave}: la foto del cuerpo no cargó`);
        if (cuerpo.some((src) => src?.includes("consultorio-psiquiatria-01"))) {
          fallas.push(`${clave}: sigue la foto vieja del consultorio`);
        }
      }

      await contexto.close();
    }
  }
} finally {
  await navegador.close();
  await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
}

if (fallas.length) {
  console.error(`Instalaciones (${fallas.length}):`);
  for (const falla of fallas) console.error(`- ${falla}`);
  process.exit(1);
}
console.log("Portadas panorámicas, galería de Estancia, contraste, desborde 0 y CLS 0.");
