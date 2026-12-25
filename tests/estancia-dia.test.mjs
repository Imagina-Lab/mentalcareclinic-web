import assert from "node:assert/strict";
import test from "node:test";
import { estanciaResidencial } from "../src/content/estancia-residencial.mjs";
import { promptDeSistema } from "../server/chat/prompt.mjs";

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

test("la sección Un día en MentalCareClinic conserva el texto aprobado", () => {
  const dia = estanciaResidencial.dia;
  assert.equal(dia.titulo, TEXTOS[0]);
  assert.deepEqual(dia.parrafos, [TEXTOS[1], TEXTOS[2], TEXTOS[3], TEXTOS[10], TEXTOS[11]]);
  assert.deepEqual(dia.talleres, TEXTOS.slice(4, 10));
  assert.equal(dia.cierre, TEXTOS[12]);
  assert.equal(estanciaResidencial.cierre.texto.includes("961 100 3707"), true);
  assert.equal(estanciaResidencial.cierre.texto.includes("no tiene costo"), true);
});

test("las modalidades nuevas se publican sin psiquiátrica y el cierre queda una sola vez", () => {
  assert.equal(estanciaResidencial.modalidadesTitulo, "Modalidades de estancia y acompañamiento");
  assert.equal(
    estanciaResidencial.modalidadesIntro,
    "En MentalCareClinic entendemos que cada persona tiene una historia, necesidades y tiempos propios. Por ello, ofrecemos distintas modalidades de acompañamiento que se adaptan a cada etapa de su proceso de recuperación y bienestar.",
  );
  assert.equal(estanciaResidencial.servicios[0].plazo, "De 2 a 5 días");
  assert.equal(estanciaResidencial.servicios[1].plazo, "De 15 días a 3 meses, según evolución");
  assert.equal(estanciaResidencial.servicios[2].plazo, "Duración mínima de 6 meses");
  assert.equal(estanciaResidencial.servicios[3].plazo, "Programa de día sin pernocta · Turnos matutino y vespertino");
  assert.equal(
    estanciaResidencial.modalidadesNota,
    "Todas nuestras modalidades son de carácter voluntario y no hospitalario. La elección del programa se realiza mediante una valoración previa, considerando las necesidades particulares de cada persona y respetando su autonomía.",
  );
  const erep = `${estanciaResidencial.servicios[1].nombre} ${estanciaResidencial.servicios[1].plazo} ${estanciaResidencial.servicios[1].descripcion}`;
  assert.equal(/psiquiátric[oa]/i.test(erep), false);
  assert.equal(estanciaResidencial.dia.cierre, "MentalCareClinic | Un lugar para reencontrarse.");
  assert.equal(estanciaResidencial.cierre.texto.includes("961 100 3707"), true);
});

test("LuzMar conoce Un día en MentalCareClinic", () => {
  const prompt = promptDeSistema();
  for (const texto of TEXTOS) {
    assert.equal(prompt.includes(texto), true, texto);
  }
});

test("LuzMar conoce las modalidades nuevas y no usa psiquiátrica en EREP", () => {
  const prompt = promptDeSistema();
  for (const texto of [
    estanciaResidencial.modalidadesIntro,
    estanciaResidencial.servicios[0].descripcion,
    estanciaResidencial.servicios[1].descripcion,
    estanciaResidencial.servicios[2].descripcion,
    estanciaResidencial.servicios[3].descripcion,
    estanciaResidencial.modalidadesNota,
    "De 2 a 5 días",
    "De 15 días a 3 meses, según evolución",
    "Duración mínima de 6 meses",
    "Programa de día sin pernocta · Turnos matutino y vespertino",
  ]) {
    assert.equal(prompt.includes(texto), true, texto);
  }
  const erep = prompt.slice(prompt.indexOf("Estancia Breve para Estabilización (EREP)"), prompt.indexOf("Estancia Residencial de Puertas Abiertas"));
  assert.equal(/psiquiátric[oa]/i.test(erep), false);
  assert.equal(/psiquiatric[oa]/i.test(prompt.normalize("NFD").replace(/\p{M}/gu, "")), false);
});
