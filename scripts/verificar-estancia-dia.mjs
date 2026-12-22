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
      const modalidades = [...document.querySelectorAll("h2")].find((nodo) => nodo.textContent === "Modalidades de estancia y acompañamiento");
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
        cierreUnico: (document.body.innerText.match(/MentalCareClinic \| Un lugar para reencontrarse\./g) ?? []).length,
        psiquiatrica: /psiquiátric[oa]/i.test(document.body.innerText),
        modalidades: [
          "Modalidades de estancia y acompañamiento",
          "En MentalCareClinic entendemos que cada persona tiene una historia, necesidades y tiempos propios. Por ello, ofrecemos distintas modalidades de acompañamiento que se adaptan a cada etapa de su proceso de recuperación y bienestar.",
          "Estancia para Valoración Global",
          "De 2 a 5 días",
          "Un primer paso para comprender lo que está sucediendo. A través de la observación cotidiana, entrevistas y valoraciones multidisciplinarias, buscamos conocer la situación emocional, psicológica, médica y familiar de cada persona, con el propósito de orientar el diagnóstico y proponer un plan de atención individualizado.",
          "Estancia Breve para Estabilización (EREP)",
          "De 15 días a 3 meses, según evolución",
          "Dirigida a personas que atraviesan un periodo de inestabilidad emocional y requieren mayor acompañamiento. Ofrecemos un entorno residencial estructurado, cuidados de enfermería, acompañamiento terapéutico y seguimiento cotidiano, en coordinación con sus especialistas, para favorecer la estabilización y la recuperación progresiva de sus hábitos de vida.",
          "Estancia Residencial de Puertas Abiertas (ERPA)",
          "Duración mínima de 6 meses",
          "Una experiencia de vida en comunidad, abierta y voluntaria, orientada a fortalecer la autonomía, las relaciones interpersonales y la construcción de un proyecto de vida propio. Integra acompañamiento terapéutico, talleres creativos, actividades recreativas y salidas familiares, favoreciendo la recuperación de habilidades y la reintegración social progresiva.",
          "Medio Camino",
          "Programa de día sin pernocta · Turnos matutino y vespertino",
          "Una alternativa para quienes desean continuar su proceso de recuperación sin dejar de vivir en casa. Mediante actividades grupales, talleres, espacios de escucha y acompañamiento cotidiano, favorecemos la organización de rutinas, el desarrollo de habilidades sociales y la reincorporación gradual a la vida familiar, académica y laboral.",
          "Todas nuestras modalidades son de carácter voluntario y no hospitalario. La elección del programa se realiza mediante una valoración previa, considerando las necesidades particulares de cada persona y respetando su autonomía.",
        ].filter((item) => !document.body.innerText.includes(item)),
      };
    }, TEXTOS);
    if (!medida.presente) fallas.push(`${vista.width}: falta la sección`);
    if (!medida.orden) fallas.push(`${vista.width}: la sección no queda entre Modalidades y el cierre`);
    if (medida.faltan.length) fallas.push(`${vista.width}: falta ${medida.faltan.join(" | ")}`);
    if (medida.talleres !== 6) fallas.push(`${vista.width}: talleres ${medida.talleres}`);
    if (medida.overflow !== 0) fallas.push(`${vista.width}: desborde ${medida.overflow}`);
    if (medida.cls !== 0) fallas.push(`${vista.width}: CLS ${medida.cls}`);
    if (medida.cierreUnico !== 1) fallas.push(`${vista.width}: el cierre aparece ${medida.cierreUnico} veces`);
    if (medida.psiquiatrica) fallas.push(`${vista.width}: aparece psiquiátrica o psiquiátrico`);
    if (medida.modalidades.length) fallas.push(`${vista.width}: faltan modalidades ${medida.modalidades.join(" | ")}`);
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
