import assert from "node:assert/strict";
import test from "node:test";
import {
  FRASE,
  contieneMedicinaGeneral,
  revisarMedicinaGeneral,
} from "../scripts/build-checks/verificar-medicina-general.mjs";

function pagina(cuerpo) {
  return { ruta: "/consulta-externa", cuerpo: `<html><main>${cuerpo}</main></html>` };
}

test("una página sin la frase pasa", () => {
  assert.equal(FRASE, "medicina general");
  assert.equal(contieneMedicinaGeneral("Psiquiatría, psicología clínica y psicoterapia."), false);
  assert.equal(contieneMedicinaGeneral("medicina"), false);
  assert.equal(contieneMedicinaGeneral("general"), false);
  const fallas = revisarMedicinaGeneral([
    pagina("Psiquiatría, psicología clínica y psicoterapia psicoanalítica."),
    {
      ruta: "/",
      cuerpo:
        '<html><script type="application/ld+json">{"name":"Consulta externa: psiquiatría, psicología clínica y psicoterapia"}</script></html>',
    },
  ]);
  assert.deepEqual(fallas, []);
});

test("falla si medicina general aparece en el HTML, con otra caja o con acentos", () => {
  for (const texto of ["medicina general", "Medicina General", "MEDICINA GENERAL", "Medicína Géneral", "medicina   general"]) {
    assert.equal(contieneMedicinaGeneral(texto), true, texto);
    const fallas = revisarMedicinaGeneral([pagina(`<p>${texto}</p>`)]);
    assert.ok(
      fallas.some((falla) => falla.includes("medicina general") && !falla.includes("JSON-LD")),
      texto,
    );
  }

  const enAtributo = revisarMedicinaGeneral([pagina('<img alt="Medicina general en la clínica">')]);
  assert.ok(enAtributo.some((falla) => falla.includes("medicina general") && !falla.includes("JSON-LD")));
});

test("falla si medicina general solo está en el JSON-LD", () => {
  const literal = revisarMedicinaGeneral([
    {
      ruta: "/consulta-externa",
      cuerpo:
        '<html><script type="application/ld+json">{"name":"Consulta externa y medicina general"}</script><main>Psiquiatría</main></html>',
    },
  ]);
  assert.deepEqual(literal, ["/consulta-externa: aparece «medicina general» en el JSON-LD"]);

  const conAcentoEscapado = revisarMedicinaGeneral([
    {
      ruta: "/",
      cuerpo: '<html><script type="application/ld+json">{"name":"medic\\u00edna general"}</script></html>',
    },
  ]);
  assert.deepEqual(conAcentoEscapado, ["/: aparece «medicina general» en el JSON-LD"]);
});
