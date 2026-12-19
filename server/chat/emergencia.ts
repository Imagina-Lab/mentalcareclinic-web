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

export function normalizarRiesgo(texto: string) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function esEmergencia(texto: string) {
  const plano = normalizarRiesgo(texto);
  return FRASES.some((frase) => plano.includes(frase));
}
