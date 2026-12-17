import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buscarEnDirectorio,
  debeDetener,
  hallazgosEnTexto,
  lineaDeInforme,
} from "../scripts/build-checks/verificar-marcadores.mjs";

test("solo VERCEL_ENV=production detiene el build", () => {
  assert.equal(debeDetener({ VERCEL_ENV: "production" }), true);
  assert.equal(debeDetener({ VERCEL_ENV: "preview" }), false);
  assert.equal(debeDetener({ VERCEL_ENV: "development" }), false);
  assert.equal(debeDetener({}), false);
});

test("el escaneo encuentra cada tipo de marcador y deja fuera las imágenes", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "mcc-marcadores-"));
  await writeFile(
    path.join(dir, "pagina.html"),
    [
      '<img alt="sala [VERIFICAR el alt]">',
      '<meta property="og:title" content="[BORRADOR en og]">',
      '<script type="application/ld+json">{"name":"[POR CONFIRMAR en jsonld]"}</script>',
      '<p data-verificar="muestra">cartel</p>',
      "<span>&#91;REVISAR en entidad</span>",
      "<span>[verificar minúsculas]</span>",
      "<span>[HORARIO POR CONFIRMAR]</span>",
    ].join("\n"),
  );
  const minificado = `${"x".repeat(300)}\\u005BVERIFICAR en js`;
  await writeFile(path.join(dir, "app.js"), minificado);
  await writeFile(path.join(dir, "estilos.css"), ".a{content:'[REVISAR en css'}");
  await writeFile(path.join(dir, "sitemap.xml"), "<loc>[POR CONFIRMAR en xml]</loc>");
  await writeFile(path.join(dir, "nota.txt"), "[BORRADOR en txt]");
  await writeFile(path.join(dir, "foto.png"), "[VERIFICAR no debe leerse]");
  await writeFile(path.join(dir, "limpio.html"), "<p>sin marca</p>");

  const hallazgos = await buscarEnDirectorio(dir);
  const informe = hallazgos.map((hallazgo) => lineaDeInforme(hallazgo, dir)).join("\n");

  assert.match(informe, /pagina\.html:1: \[VERIFICAR el alt\]/);
  assert.match(informe, /pagina\.html:2: \[BORRADOR en og\]/);
  assert.match(informe, /pagina\.html:3: \[POR CONFIRMAR en jsonld\]/);
  assert.match(informe, /pagina\.html:4: data-verificar="muestra"/);
  assert.match(informe, /pagina\.html:5: &#91;REVISAR en entidad/);
  assert.match(informe, /pagina\.html:6: \[verificar minúsculas\]/);
  assert.doesNotMatch(informe, /HORARIO/);
  assert.match(informe, /app\.js:1:offset \d+: \\u005BVERIFICAR en js/);
  assert.match(informe, /estilos\.css:1: \[REVISAR en css/);
  assert.match(informe, /sitemap\.xml:1: \[POR CONFIRMAR en xml\]/);
  assert.match(informe, /nota\.txt:1: \[BORRADOR en txt\]/);
  assert.doesNotMatch(informe, /foto\.png/);
  assert.doesNotMatch(informe, /limpio\.html/);
});

test("un texto sin marcadores no produce hallazgos", () => {
  assert.deepEqual(hallazgosEnTexto("<p>La cita de información es sin costo.</p>"), []);
});

const PATRONES = [
  ["BORRADOR", "[BORRADOR: titularidad]"],
  ["VERIFICAR", "[VERIFICAR antes de publicar]"],
  ["POR CONFIRMAR", "[POR CONFIRMAR: número]"],
  ["REVISAR", "[REVISAR con abogado]"],
  ["PENDIENTE", "[PENDIENTE de dato]"],
  ["TODO-PUBLICAR", "Nota TODO-PUBLICAR el horario"],
];

for (const [nombre, marca] of PATRONES) {
  test(`el patrón ${nombre} detiene producción`, async () => {
    const hallazgos = hallazgosEnTexto(`<p>${marca}</p>`);
    assert.equal(hallazgos.length, 1, JSON.stringify(hallazgos));
    assert.match(hallazgos[0].muestra, new RegExp(nombre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
    const resultado = await correrGuarda(marca, "production");
    const salida = `${resultado.stdout}\n${resultado.stderr}`;
    assert.notEqual(resultado.status, 0, salida);
    assert.match(salida, /Marcadores de publicación/);
  });
}

test("pendiente suelto y el horario no son marcadores", () => {
  assert.deepEqual(hallazgosEnTexto("<p>queda pendiente el horario [HORARIO POR CONFIRMAR]</p>"), []);
});

const COFEPRIS = "[POR CONFIRMAR: número de aviso o permiso COFEPRIS]";

async function correrGuarda(html, entorno) {
  const raiz = await mkdtemp(path.join(tmpdir(), "mcc-guarda-"));
  await mkdir(path.join(raiz, "dist"));
  await writeFile(path.join(raiz, "dist", "pagina.html"), html);
  return spawnSync(process.execPath, [path.resolve("scripts/build-checks/verificar-marcadores.mjs")], {
    cwd: raiz,
    encoding: "utf8",
    env: { ...process.env, VERCEL_ENV: entorno },
  });
}

test("el fixture y el COFEPRIS real detienen producción y en preview solo avisan", async () => {
  const fuente = await readFile(path.resolve("src/config/site.ts"), "utf8");
  assert.match(fuente, /cofepris: "\[POR CONFIRMAR: número de aviso o permiso COFEPRIS\]"/);
  assert.ok(hallazgosEnTexto(fuente).some((hallazgo) => hallazgo.muestra.includes("POR CONFIRMAR")));

  for (const entorno of ["production", "preview"]) {
    const resultado = await correrGuarda(COFEPRIS, entorno);
    const salida = `${resultado.stdout}\n${resultado.stderr}`;
    console.log(`\n--- COFEPRIS ${entorno} (exit ${resultado.status}) ---\n${salida.trim()}`);
    if (entorno === "production") assert.notEqual(resultado.status, 0, salida);
    else assert.equal(resultado.status, 0, salida);
    assert.match(salida, /\[POR CONFIRMAR: número de aviso o permiso COFEPRIS\]/);
    if (entorno === "preview") assert.match(salida, /se detendría/);
  }
});
