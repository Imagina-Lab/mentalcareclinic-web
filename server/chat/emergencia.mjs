const FRASES = [
  "suicid",
  "matarme",
  "quitarme la vida",
  "no quiero vivir",
  "hacerme dano",
  "cortarme",
  "sobredosis",
  "emergencia",
];

export function normalizarRiesgo(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function esEmergencia(texto) {
  const plano = normalizarRiesgo(texto);
  return FRASES.some((frase) => plano.includes(frase));
}
