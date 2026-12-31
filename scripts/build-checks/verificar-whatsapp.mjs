import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const NUMERO = {
  consulta: "529613692795",
  residencial: "529611003707",
};
const TEL = {
  consulta: "tel:+529613692795",
  residencial: "tel:+529611003707",
  general: "tel:+529611003707",
};

function numeroDeUnidad(unidad) {
  if (unidad === "consulta") return NUMERO.consulta;
  if (unidad === "residencial" || unidad === "general") return NUMERO.residencial;
  return "";
}

function telDeUnidad(unidad) {
  if (unidad === "consulta") return TEL.consulta;
  if (unidad === "residencial" || unidad === "general") return TEL.residencial;
  return "";
}
const NOMBRE = {
  consulta: "MentalCareClinic - Consulta Externa",
  residencial: "MentalCareClinic - Estancia Residencial",
};
const DOMICILIO = {
  consulta: "Av. 15 Norte Oriente 539, interior A, col. La Pimienta, CP 29034, Tuxtla Gutiérrez",
  residencial:
    "Av. 15 Norte Oriente 539, interiores 2, 3, 4 y 5, col. La Pimienta, CP 29034, Tuxtla Gutiérrez",
};

const RESIDENCIALES = new Set(["/estancia-residencial"]);
const AMBAS = new Set([
  "/",
  "/avisodeprivacidad",
  "/404",
  "/publicaciones",
  "/publicaciones/2026-12",
  "/publicaciones/confirmar",
  "/publicaciones/baja",
]);

const PROHIBIDO = [
  "593",
  "29037",
  "29010",
  "interior 1",
  "Sumidero",
  "Calzada",
  "interiores 2, 3 y 4",
  "entre 4a",
  "#539",
  "#593",
  "Col. La Pimienta",
  "El amor lo-cura todo",
  "A.C.",
];

/**
 * Calzada al Sumidero (C.P. 29010) solo puede salir en el cuerpo de
 * /avisodeprivacidad. Sigue prohibido en el pie y en el resto del sitio.
 * 29037 e «interior 1» no se exceptúan.
 * «El amor lo-cura todo» y «A.C.» pueden salir en el aviso y en Consulta Externa.
 * Siguen prohibidos en el pie.
 */
export const RUTA_AVISO = "/avisodeprivacidad";
export const RUTAS_AVISO_NO_PUBLICADAS = ["/aviso-de-privacidad"];

const SOLO_EN_AVISO = new Set(["29010", "Sumidero", "Calzada"]);
const MARCA_PUBLICA = new Set(["El amor lo-cura todo", "A.C."]);

function aparece(texto, cuerpo) {
  return texto === "593" ? /\b593\b/.test(cuerpo) : cuerpo.includes(texto);
}

function rutaPublica(ruta) {
  if (typeof ruta !== "string" || !ruta) return "";
  const limpia = ruta.split("?")[0].replace(/\/+$/, "");
  return limpia || "/";
}

function attr(etiqueta, nombre) {
  const coincidencia = etiqueta.match(new RegExp(`\\b${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return coincidencia ? (coincidencia[1] ?? coincidencia[2] ?? "") : "";
}

function etiquetas(html, nombre) {
  const expresion = new RegExp(`<${nombre}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, "gi");
  return [...html.matchAll(expresion)].map((coincidencia) => coincidencia[0]);
}

function numeroDeWa(href) {
  const coincidencia = href.match(/https:\/\/wa\.me\/(\d+)/);
  return coincidencia?.[1] ?? "";
}

function puntosDeContacto(html) {
  const puntos = [];
  const bloques = html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const bloque of bloques) {
    let datos;
    try {
      datos = JSON.parse(bloque[1]);
    } catch {
      continue;
    }
    const pila = [datos];
    while (pila.length) {
      const nodo = pila.pop();
      if (!nodo || typeof nodo !== "object") continue;
      if (Array.isArray(nodo)) {
        pila.push(...nodo);
        continue;
      }
      if (nodo["@type"] === "ContactPoint") puntos.push(nodo);
      pila.push(...Object.values(nodo));
    }
  }
  return puntos;
}

function puntoEsperado(unidad) {
  return {
    name: NOMBRE[unidad],
    telephone: `+${NUMERO.residencial}`,
    url: `https://wa.me/${NUMERO.residencial}`,
  };
}

/**
 * @param {{ fuente?: string, archivos?: { ruta: string | null, cuerpo: string }[] }} entrada
 * @returns {string[]}
 */
export function revisarWhatsapp({ fuente = "", archivos = [] }) {
  const fallas = [];
  const numeros = [...fuente.matchAll(/waNumero:\s*"(\d+)"/g)].map((coincidencia) => coincidencia[1]);
  const esperados = [NUMERO.consulta, NUMERO.residencial].sort();
  if (fuente && [...numeros].sort().join(",") !== esperados.join(",")) {
    fallas.push(`waNumero en site.ts: se esperaban ${esperados.join(" y ")} y llegó ${numeros.join(", ") || "(ninguno)"}`);
  }

  for (const archivo of archivos) {
    const { ruta, cuerpo } = archivo;
    const donde = ruta ?? "archivo";
    const pie = cuerpo.match(/<footer\b[\s\S]*<\/footer>/i)?.[0] ?? "";
    const sinPie = pie ? cuerpo.replace(pie, "") : cuerpo;
    for (const texto of PROHIBIDO) {
      if (MARCA_PUBLICA.has(texto) || SOLO_EN_AVISO.has(texto)) {
        if (pie && aparece(texto, pie)) fallas.push(`${donde}: aparece «${texto}» en el pie`);
      }
      if (MARCA_PUBLICA.has(texto)) {
        const deDonaciones = archivo.nombre === "donaciones.js" || rutaPublica(ruta) === "/donaciones";
        if (!ruta && !deDonaciones && aparece(texto, cuerpo)) fallas.push(`${donde}: aparece «${texto}»`);
        continue;
      }
      if (SOLO_EN_AVISO.has(texto)) {
        if (aparece(texto, sinPie) && rutaPublica(ruta) !== RUTA_AVISO && rutaPublica(ruta) !== "/donaciones") {
          fallas.push(`${donde}: aparece «${texto}»`);
        }
        continue;
      }
      if (aparece(texto, cuerpo)) fallas.push(`${donde}: aparece «${texto}»`);
    }
    for (const coincidencia of cuerpo.matchAll(/https:\/\/wa\.me\/(\d+)/g)) {
      if (!coincidencia[1].startsWith("52")) {
        fallas.push(`${donde}: wa.me sin 52 (${coincidencia[0]})`);
      }
    }
    if (!ruta || !cuerpo.includes("<html")) continue;

    if (!pie.includes(DOMICILIO.consulta) || !pie.includes(DOMICILIO.residencial)) {
      fallas.push(`${ruta}: faltan los domicilios literales en el pie`);
    }
    if (ruta === "/") {
      const sinJson = cuerpo.replace(
        /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,
        "",
      );
      const cuerpoInicio = sinJson.replace(/<footer\b[\s\S]*<\/footer>/i, "");
      if (!cuerpoInicio.includes(DOMICILIO.consulta) || !cuerpoInicio.includes(DOMICILIO.residencial)) {
        fallas.push("/: faltan los domicilios literales fuera del JSON-LD");
      }
    }

    const anclas = etiquetas(cuerpo, "a");
    const whatsapp = [];
    const llamadas = [];
    for (const ancla of anclas) {
      const href = attr(ancla, "href");
      if (href.includes("wa.me/")) {
        whatsapp.push(ancla);
        const unidad = attr(ancla, "data-unidad");
        const numero = numeroDeWa(href);
        if (attr(ancla, "data-track") !== "whatsapp") {
          fallas.push(`${ruta}: wa.me sin data-track="whatsapp" (${href})`);
        }
        const numeroEsperado = numeroDeUnidad(unidad);
        if (!numeroEsperado) {
          fallas.push(`${ruta}: wa.me sin data-unidad de una unidad (${href})`);
        } else if (numero !== numeroEsperado || !href.startsWith(`https://wa.me/${numeroEsperado}`)) {
          fallas.push(`${ruta}: data-unidad=${unidad} no coincide con ${href}`);
        }
        if (!href.startsWith("https://wa.me/52")) {
          fallas.push(`${ruta}: ${href} no empieza por https://wa.me/52`);
        }
      }
      if (href.startsWith("tel:")) {
        if (href === "tel:911" || href === "tel:8009112000") continue;
        llamadas.push(ancla);
        const unidad = attr(ancla, "data-unidad");
        const telEsperado = telDeUnidad(unidad);
        if (!telEsperado) {
          fallas.push(`${ruta}: tel sin data-unidad de una unidad (${href})`);
        } else if (href !== telEsperado) {
          fallas.push(`${ruta}: data-unidad=${unidad} no coincide con ${href}`);
        }
      }
    }

    const puntos = puntosDeContacto(cuerpo);
    const unidadesJson = RESIDENCIALES.has(ruta)
      ? ["residencial"]
      : ruta === "/consulta-externa"
        ? ["consulta"]
        : AMBAS.has(ruta)
          ? ["consulta", "residencial"]
          : [];
    if (unidadesJson.length) {
      if (puntos.length !== unidadesJson.length) {
        fallas.push(`${ruta}: el JSON-LD tiene ${puntos.length} ContactPoint y se esperaban ${unidadesJson.length}`);
      }
      for (const unidad of unidadesJson) {
        const esperado = puntoEsperado(unidad);
        const encontrado = puntos.find((punto) => punto.name === esperado.name);
        if (!encontrado) {
          fallas.push(`${ruta}: falta ContactPoint «${esperado.name}»`);
          continue;
        }
        if (encontrado.telephone !== esperado.telephone || encontrado.url !== esperado.url) {
          fallas.push(
            `${ruta}: ContactPoint «${esperado.name}» tiene telephone=${encontrado.telephone} url=${encontrado.url}`,
          );
        }
      }
    }

    if (RESIDENCIALES.has(ruta)) {
      const hrefs = whatsapp.map((ancla) => attr(ancla, "href"));
      const tels = llamadas.map((ancla) => attr(ancla, "href"));
      if (!hrefs.some((href) => href.startsWith("https://wa.me/529611003707"))) {
        fallas.push(`${ruta}: falta wa.me/529611003707`);
      }
      if (!tels.includes("tel:+529611003707")) fallas.push(`${ruta}: falta tel:+529611003707`);
      if (cuerpo.includes("2795")) fallas.push(`${ruta}: aparece 2795`);
    }
    if (ruta === "/consulta-externa") {
      const hrefs = whatsapp.map((ancla) => attr(ancla, "href"));
      if (!hrefs.some((href) => href.startsWith("https://wa.me/529613692795"))) {
        fallas.push(`${ruta}: falta wa.me/529613692795`);
      }
    }
  }
  return fallas;
}

function rutaDe(raiz, archivo) {
  const rel = path.relative(raiz, archivo).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel === "404.html") return "/404";
  if (rel.endsWith("/index.html")) return `/${rel.slice(0, -"/index.html".length)}`;
  if (rel.endsWith(".html")) return `/${rel.slice(0, -".html".length)}`;
  return null;
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

async function main() {
  const texto = new Set([".html", ".txt", ".xml", ".svg", ".js", ".css", ".json", ".mjs"]);
  const raiz = path.resolve("dist");
  const fuente = [
    await readFile(path.resolve("src/config/site.ts"), "utf8"),
    await readFile(path.resolve("src/config/datos-oficiales.mjs"), "utf8"),
  ].join("\n");
  const archivos = [];
  for (const archivo of await walk(raiz)) {
    if (!texto.has(path.extname(archivo))) continue;
    const cuerpo = await readFile(archivo, "utf8");
    const ruta = archivo.endsWith(".html") ? rutaDe(raiz, archivo) : null;
    archivos.push({ ruta, cuerpo, nombre: path.basename(archivo) });
  }
  const fallas = revisarWhatsapp({ fuente, archivos });
  if (fallas.length) {
    console.error(`WhatsApp y domicilios (${fallas.length}):`);
    for (const falla of fallas) console.error(`- ${falla}`);
    process.exit(1);
  }
  console.log("WhatsApp, teléfonos y domicilios correctos.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
