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

test("LuzMar conoce Un día en MentalCareClinic", () => {
  const prompt = promptDeSistema();
  for (const texto of TEXTOS) {
    assert.equal(prompt.includes(texto), true, texto);
  }
});
