/** URL canónica. AP-2026-11-26-10 fija https://app.mentalcareclinic.com en CI y en .env.example. */
export const URL_LOCAL = "http://127.0.0.1:43123";
export const URL_INDEXABLE = "https://www.mentalcareclinic.com";

export function pideIndexar(env = process.env) {
  return (env.PUBLIC_INDEXAR ?? "").trim() === "1";
}

/**
 * Con PUBLIC_INDEXAR=1 la única URL válida es la de www.
 * Vacío o 0 no indexa y no exige ese cambio.
 */
export function errorDeIndexacion(env = process.env) {
  if (!pideIndexar(env)) return "";
  const url = (env.PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (url === URL_INDEXABLE) return "";
  const llegada = url || "(vacío)";
  return `Para indexar hace falta PUBLIC_INDEXAR=1 y PUBLIC_SITE_URL=${URL_INDEXABLE}. Llegó PUBLIC_SITE_URL=${llegada}. Mientras www siga en Google Sites no se indexa; este paso no cambia el DNS ni Google Sites.`;
}

export function urlDelSitio() {
  const error = errorDeIndexacion();
  if (error) {
    console.error(error);
    process.exit(1);
  }
  const valor = (process.env.PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (process.env.VERCEL_ENV === "production" && !valor) {
    console.error("Falta PUBLIC_SITE_URL en el build de producción.");
    process.exit(1);
  }
  return valor || URL_LOCAL;
}
