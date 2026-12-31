import { neon } from "@neondatabase/serverless";

export function urlBaseDonaciones(env = process.env) {
  return String(env.DONACIONES_DATABASE_URL ?? "").trim();
}

export function baseConfigurada(env = process.env) {
  return Boolean(urlBaseDonaciones(env));
}

export function crearBd(env = process.env, opciones = {}) {
  if (opciones.bd) return opciones.bd;
  const url = urlBaseDonaciones(env);
  if (!url) {
    const error = new Error("base_no_configurada");
    error.codigo = "base_no_configurada";
    throw error;
  }
  const sql = neon(url);
  return {
    async query(texto, params = []) {
      return sql.query(texto, params);
    },
  };
}
