import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { contieneMedicinaGeneral } from "../scripts/build-checks/verificar-medicina-general.mjs";

const EXPECTATIVAS =
  "Cada proceso es distinto. La EREP es un periodo breve de estabilización y reorganización para continuar el tratamiento; en la valoración inicial el equipo le explica qué puede esperar en su caso y revisan juntos el avance.";

const PARRAFO_LEGAL =
  "El amor lo-cura todo, A.C., asociación civil sin fines de lucro, que opera bajo los nombres comerciales «MentalCareClinic - Consulta Externa» y «MentalCareClinic - Estancia Residencial» (en adelante, «MentalCareClinic» o «el responsable»), con domicilio legal en Calzada al Sumidero núm. 2224, col. El Valle, C.P. 29010, Tuxtla Gutiérrez, Chiapas, México, es responsable del tratamiento de sus datos personales conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP).";

const FINALIDADES =
  "Valorar la pertinencia de un ingreso y prestar los servicios de la Estancia Residencial: la Valoración Global, la Estancia Breve para Estabilización (EREP), la Residencia de Puertas Abiertas (ERPA) y Medio Camino, en horarios fijos y sin pernocta.";

function plano(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function contiene(texto, palabra) {
  return plano(texto).includes(plano(palabra));
}

test("las expectativas de la EREP no contienen cura ni garantiza", () => {
  const fuente = readFileSync(new URL("../src/content/estabilizacion.ts", import.meta.url), "utf8");
  const pagina = readFileSync(new URL("../src/pages/estabilizacion.astro", import.meta.url), "utf8");
  const coincidencia = fuente.match(/expectativas:\s*\n\s*"([^"]*)"/);
  assert.ok(coincidencia, "falta la clave expectativas");
  assert.equal(coincidencia[1], EXPECTATIVAS);
  assert.equal(fuente.includes("noCura"), false);
  assert.equal(pagina.includes("estabilizacion.expectativas"), true);
  assert.equal(pagina.includes("noCura"), false);
  assert.equal(contiene(coincidencia[1], "cura"), false);
  assert.equal(contiene(coincidencia[1], "garantiza"), false);
  assert.equal(contiene("no Garantiza una CÚRA", "cura"), true);
  assert.equal(contiene("no Garantiza una CÚRA", "garantiza"), true);
  assert.equal(contiene("garantíza", "garantiza"), true);
});

test("el aviso trae el párrafo legal y ya no publica domicilio fiscal ni RFC", () => {
  const fuente = readFileSync(new URL("../src/content/privacidad.ts", import.meta.url), "utf8");
  const publico = fuente.replaceAll("**", "");
  const pagina = readFileSync(new URL("../src/pages/avisodeprivacidad.astro", import.meta.url), "utf8");
  assert.equal(publico.includes(PARRAFO_LEGAL), true);
  assert.equal(publico.includes(FINALIDADES), true);
  assert.equal(fuente.includes("Última actualización: 17 de diciembre de 2026"), true);
  assert.equal(fuente.includes("Domicilio fiscal:"), false);
  assert.equal(fuente.includes("RFC:"), false);
  assert.equal(fuente.includes("pendientes."), false);
  assert.doesNotMatch(fuente, /\[(PENDIENTE|ABOGADO|VER ACTA|POR CONFIRMAR|BORRADOR|VERIFICAR|REVISAR)/);
  assert.doesNotMatch(pagina, /<form\b/i);
  assert.doesNotMatch(fuente, /<form\b/i);
  const sitio = readFileSync(new URL("../src/config/site.ts", import.meta.url), "utf8");
  assert.match(sitio, /\[POR CONFIRMAR: RFC\]/);
  assert.match(sitio, /\[POR CONFIRMAR: domicilio fiscal\]/);
  assert.match(sitio, /\[POR CONFIRMAR: razón social o nombre de la persona física titular\]/);
});

/**
 * Guarda de los textos fuente del aviso, que no entran en dist.
 * Pura: mismo arreglo de entrada, mismas fallas. Ignora mayúsculas y acentos.
 * @param {{ ruta: string, cuerpo: string }[]} textos
 */
function fallasMedicinaGeneral(textos) {
  const fallas = [];
  for (const { ruta, cuerpo } of textos) {
    if (contieneMedicinaGeneral(cuerpo)) fallas.push(`${ruta}: aparece «medicina general»`);
  }
  return fallas;
}

test("el aviso público no contiene medicina general", () => {
  const fuente = readFileSync(new URL("../src/content/privacidad.ts", import.meta.url), "utf8");
  const pagina = readFileSync(new URL("../src/pages/avisodeprivacidad.astro", import.meta.url), "utf8");
  assert.deepEqual(
    fallasMedicinaGeneral([
      { ruta: "src/content/privacidad.ts", cuerpo: fuente },
      { ruta: "src/pages/avisodeprivacidad.astro", cuerpo: pagina },
    ]),
    [],
  );
});

test("la guarda del borrador falla si medicina general aparece en el texto", () => {
  for (const texto of ["medicina general", "Medicina General", "MEDICINA GENERAL", "Medicína Géneral", "medicina   general"]) {
    const fallas = fallasMedicinaGeneral([{ ruta: "ejemplo", cuerpo: `Atención de ${texto}.` }]);
    assert.deepEqual(fallas, ["ejemplo: aparece «medicina general»"], texto);
  }
  assert.deepEqual(fallasMedicinaGeneral([{ ruta: "ejemplo", cuerpo: "psiquiatría y psicología clínica" }]), []);
});

const FACTURACION =
  "Datos de facturación y pago: nombre o razón social de quien paga, RFC, régimen fiscal, domicilio fiscal, uso de CFDI y correo para recibir facturas. El pago se hace en efectivo o por transferencia bancaria a la cuenta de la A.C.";

const COORDINACION =
  "Comunicación con el médico o el profesional de salud que ya atiende a su familiar, con su consentimiento, o valoración del equipo de la clínica cuando hace falta para dar continuidad.";

const PSIQUIATRIA_EQUIPO =
  "Psiquiatría: valoración, ajuste de la medicación y coordinación con el resto del equipo.";

test("los textos de facturación y de residencia quedan fijos", () => {
  const privacidad = readFileSync(new URL("../src/content/privacidad.ts", import.meta.url), "utf8").split("\n");
  const residencia = readFileSync(new URL("../src/content/residencia.ts", import.meta.url), "utf8").split("\n");
  assert.equal(privacidad.join("\n").replaceAll("**", "").includes(FACTURACION), true);
  assert.equal(residencia[101].includes(COORDINACION), true);
  assert.equal(residencia[235].includes(PSIQUIATRIA_EQUIPO), true);
  assert.equal(privacidad.join("\n").includes("pendientes.facturacion"), false);
  assert.equal(residencia.join("\n").includes("médico tratante"), false);
});

test("los domicilios públicos siguen en CP 29034 e interior A", () => {
  const fuente = readFileSync(new URL("../src/config/site.ts", import.meta.url), "utf8");
  assert.match(
    fuente,
    /consulta: "Av\. 15 Norte Oriente 539, interior A, col\. La Pimienta, CP 29034, Tuxtla Gutiérrez"/,
  );
  assert.match(
    fuente,
    /"Av\. 15 Norte Oriente 539, interiores 2, 3, 4 y 5, col\. La Pimienta, CP 29034, Tuxtla Gutiérrez"/,
  );
  assert.match(fuente, /export const codigoPostal = "29034"/);
});
