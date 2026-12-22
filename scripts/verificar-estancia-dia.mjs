import { chromium } from "playwright-core";
import { chromeEjecutable, servir } from "./servir.mjs";

const TEXTOS = [
  "Un día en MentalCareClinic",
  "En nuestra residencia, cada día es una oportunidad para conocerse mejor, descubrir nuevas habilidades y disfrutar de la convivencia en comunidad.",
  "Las mañanas comienzan con actividades de autocuidado, expresión emocional y activación física, seguidas de espacios de psicoterapia grupal, escritura y relajación.",
  "Por las tardes, la creatividad y el aprendizaje cobran protagonismo a través de nuestros talleres y actividades recreativas.",
  "📚 Taller de lectura.",
  "🪴 Elaboración de macetas.",
  "🕯️ Elaboración de velas artesanales.",
  "🎨 Taller de pintura creativa.",
  "🎲 Juegos de mesa y convivencia.",
  "🎬 Documentales y pláticas de interés médico.",
  "Al finalizar el día, compartimos espacios de reflexión y escucha antes del descanso nocturno.",
  "Cada actividad está pensada para favorecer el bienestar emocional, fortalecer la autonomía, recuperar hábitos saludables y redescubrir el placer de las pequeñas cosas de la vida cotidiana.",
  "MentalCareClinic | Un lugar para reencontrarse.",
];

const puerto = 8791;
const servidor = await servir("dist", puerto);
const navegador = await chromium.launch({
  executablePath: await chromeEjecutable(),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const fallas = [];

try {
  for (const vista of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ]) {
    const contexto = await navegador.newContext({ viewport: vista });
    const pagina = await contexto.newPage();
    await pagina.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((lista) => {
        for (const entrada of lista.getEntries()) {
          if (!entrada.hadRecentInput) window.__cls += entrada.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await pagina.goto(`http://127.0.0.1:${puerto}/estancia-residencial`, { waitUntil: "networkidle" });
    await pagina.evaluate(() => document.fonts?.ready);
    const medida = await pagina.evaluate((textos) => {
      const seccion = document.querySelector(".dia-residencia");
      const modalidades = [...document.querySelectorAll("h2")].find((nodo) => nodo.textContent === "Modalidades");
      const cierre = [...document.querySelectorAll("h2")].find((nodo) => nodo.textContent === "Cita de información sin costo");
      const texto = seccion?.innerText ?? "";
      return {
        presente: Boolean(seccion),
        orden:
          Boolean(modalidades && seccion && cierre) &&
          modalidades.compareDocumentPosition(seccion) === Node.DOCUMENT_POSITION_FOLLOWING &&
          seccion.compareDocumentPosition(cierre) === Node.DOCUMENT_POSITION_FOLLOWING,
        faltan: textos.filter((item) => !texto.includes(item)),
        talleres: seccion ? seccion.querySelectorAll(".dia-talleres li").length : 0,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        cls: window.__cls ?? 0,
      };
    }, TEXTOS);
    if (!medida.presente) fallas.push(`${vista.width}: falta la sección`);
    if (!medida.orden) fallas.push(`${vista.width}: la sección no queda entre Modalidades y el cierre`);
    if (medida.faltan.length) fallas.push(`${vista.width}: falta ${medida.faltan.join(" | ")}`);
    if (medida.talleres !== 6) fallas.push(`${vista.width}: talleres ${medida.talleres}`);
    if (medida.overflow !== 0) fallas.push(`${vista.width}: desborde ${medida.overflow}`);
    if (medida.cls !== 0) fallas.push(`${vista.width}: CLS ${medida.cls}`);
    await contexto.close();
  }
} finally {
  await navegador.close();
  await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
}

if (fallas.length) {
  console.error(`Estancia, un día (${fallas.length}):`);
  for (const falla of fallas) console.error(`- ${falla}`);
  process.exit(1);
}
console.log("Un día en MentalCareClinic está completo, sin desborde y con CLS 0.");
