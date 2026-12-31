import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crearBd, urlBaseDonaciones } from "../../server/donaciones/bd.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dirSql = path.join(raiz, "db/donaciones");

function codigoSalida(error) {
  const codigo = error?.codigo || "migracion_fallida";
  console.error(JSON.stringify({ evento: "donaciones_migracion", codigo }));
  process.exit(1);
}

async function aplicarArchivo(bd, archivo) {
  const sql = await readFile(path.join(dirSql, archivo), "utf8");
  const sinComentarios = sql
    .split("\n")
    .map((linea) => linea.replace(/--.*$/, ""))
    .join("\n");
  const sentencias = sinComentarios
    .split(";")
    .map((parte) => parte.trim())
    .filter(Boolean);
  for (const sentencia of sentencias) {
    await bd.query(sentencia);
  }
}

async function main() {
  const env = process.env;
  if (!String(env.DONACIONES_DATABASE_URL ?? "").trim() || !urlBaseDonaciones(env)) {
    const error = new Error("base_no_configurada");
    error.codigo = "base_no_configurada";
    throw error;
  }
  const bd = crearBd(env);
  const abajo = process.argv.includes("--down");
  if (abajo) {
    await aplicarArchivo(bd, "001_inicial.down.sql");
    console.log(JSON.stringify({ evento: "donaciones_migracion", codigo: "rollback", version: "001_inicial" }));
    return;
  }

  await bd.query(`
    create table if not exists donaciones_migraciones (
      version text primary key,
      aplicada_en timestamptz not null default now()
    )
  `);
  const aplicadas = new Set(
    (await bd.query("select version from donaciones_migraciones")).map((fila) => fila.version),
  );
  const archivos = (await readdir(dirSql))
    .filter((nombre) => /^\d+_.*\.sql$/.test(nombre) && !nombre.endsWith(".down.sql"))
    .sort();
  for (const archivo of archivos) {
    const version = archivo.replace(/\.sql$/, "");
    if (aplicadas.has(version)) continue;
    await aplicarArchivo(bd, archivo);
    console.log(JSON.stringify({ evento: "donaciones_migracion", codigo: "aplicada", version }));
  }
}

main().catch(codigoSalida);
