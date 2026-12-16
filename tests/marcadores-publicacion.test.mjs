import assert from "node:assert/strict";
import { access, mkdtemp, writeFile } from "node:fs/promises";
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

test("el dist real conserva [BORRADOR] de consulta y ya no trae T5", async () => {
  const dist = path.resolve("dist");
  try {
    await access(path.join(dist, "consulta-externa/index.html"));
  } catch {
    return;
  }
  const informe = (await buscarEnDirectorio(dist))
    .map((hallazgo) => lineaDeInforme(hallazgo))
    .join("\n");
  assert.match(informe, /consulta-externa\/index\.html:.*\[BORRADOR/);
  assert.doesNotMatch(informe, /data-verificar/);
  assert.doesNotMatch(informe, /\[VERIFICAR/i);
});
