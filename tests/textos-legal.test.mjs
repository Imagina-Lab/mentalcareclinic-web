import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { contieneMedicinaGeneral } from "../scripts/build-checks/verificar-medicina-general.mjs";

const PARRAFO_LEGAL =
  "El amor lo-cura todo, A.C., asociación civil sin fines de lucro, que opera bajo los nombres comerciales «MentalCareClinic - Consulta Externa» y «MentalCareClinic - Estancia Residencial»";

test("el aviso v0.4 trae el responsable, la fecha, LuzMar y no publica marcadores", () => {
  const fuente = readFileSync(new URL("../src/content/privacidad.ts", import.meta.url), "utf8");
  const pagina = readFileSync(new URL("../src/pages/avisodeprivacidad.astro", import.meta.url), "utf8");
  assert.equal(fuente.includes("El amor lo-cura todo, A.C."), true);
  assert.equal(fuente.includes("asociación civil sin fines de lucro"), true);
  assert.equal(fuente.includes("Última actualización: 30 de diciembre de 2026"), true);
  assert.equal(fuente.includes("Última actualización: 22 de diciembre de 2026"), false);
  assert.equal(fuente.includes("Última actualización: 24 de diciembre de 2026"), false);
  assert.equal(fuente.includes("Última actualización: 19 de diciembre de 2026"), false);
  assert.equal(fuente.includes("Fondo para el Cuidado Mental"), true);
  assert.equal(fuente.includes("PayPal"), true);
  assert.equal(fuente.includes("Cartas del patio"), true);
  assert.equal(fuente.includes("mcc_donaciones_demo"), true);
  assert.equal(
    fuente.includes(
      "**Registro de su donativo.** Para confirmar y conciliar cada donativo, guardamos en una base de datos en la nube un registro mínimo: una referencia interna, el monto, el destino que usted eligió, el estado del pago y los números de orden y de pago que asigna PayPal. No guardamos su nombre, su correo, su dirección IP ni datos de su tarjeta, y nunca datos de salud. Neon presta el servicio de esa base de datos desde servidores ubicados en Estados Unidos, como encargado que trata los datos solo por nuestra cuenta y siguiendo nuestras instrucciones. Conservamos este registro solo el tiempo necesario para cumplir las finalidades de este aviso y nuestras obligaciones legales; después lo eliminamos.",
    ),
    true,
  );
  assert.equal(fuente.includes(["sujeta a validación", "ante el SAT"].join(" ")), false);
  assert.equal(
    fuente.includes(
      "**Aclaración sobre comprobantes fiscales:** «El amor lo-cura todo, A.C.» no es, por ahora, donataria autorizada por el SAT. Los donativos no son deducibles de impuestos y no emitimos CFDI de donativo. El comprobante de pago de PayPal y el acuse institucional no son comprobantes fiscales.",
    ),
    true,
  );
  assert.equal(fuente.includes("Pruebas de PayPal · Sin cargos reales"), false);
  const inicio23 = fuente.indexOf('titulo: "2.3 Donaciones y PayPal');
  const inicio3 = fuente.indexOf('titulo: "3. Finalidades"');
  const inicio11 = fuente.indexOf('titulo: "11. Cookies y tecnologías similares"');
  const inicio12 = fuente.indexOf('titulo: "12. Cambios a este aviso"');
  const registro = fuente.indexOf("**Registro de su donativo.**");
  const paypal23 = fuente.indexOf("**Procesamiento mediante PayPal México:**");
  assert.equal(inicio23 >= 0 && inicio3 > inicio23 && inicio11 > inicio3 && inicio12 > inicio11, true);
  assert.equal(registro > paypal23 && registro < inicio3, true);
  assert.equal(registro > inicio11 && registro < inicio12, false);
  assert.equal(
    fuente.includes(
      "Este sitio no tiene formularios de registro de pacientes, contacto ni expediente clínico. Los únicos formularios del sitio son la suscripción voluntaria al boletín mensual en la sección «Publicaciones» (apartado 2.2) y el de donaciones en la sección «Donaciones» (apartado 2.3).",
    ),
    true,
  );
  for (const linea of fuente.split("\n")) {
    if (!/donacion/i.test(linea) && !linea.includes("PayPal")) continue;
    if (linea.includes("apartado 2.2") && !linea.includes("apartado 2.3")) {
      assert.fail(`una mención de donaciones o PayPal apunta a apartado 2.2: ${linea.trim()}`);
    }
  }
  assert.equal(fuente.includes("Este sitio no tiene formularios de registro, contacto ni expediente clínico."), false);
  assert.equal(fuente.includes("2.2 Boletín mensual de salud mental"), true);
  assert.equal(fuente.includes("2.3 Donaciones y PayPal (Fondo para el Cuidado Mental y Cartas del patio)"), true);
  assert.equal(fuente.includes("Hoy este sitio no tiene boletín ni formularios de suscripción."), false);
  assert.equal(fuente.includes("Plus Five Five, Inc."), true);
  assert.equal(fuente.includes("evaluaciones psiquiátricas, psicológicas y médicas"), true);
  assert.equal(fuente.includes("LuzMar"), true);
  assert.equal(fuente.includes("no solicita nombre de pila ni ningún otro dato personal"), true);
  assert.equal(fuente.includes("LuzMar no solicita nombre de pila ni ningún otro dato personal"), true);
  for (const marcador of ["[BORRADOR", "[VERIFICAR", "[POR CONFIRMAR", "[REVISAR", "[PENDIENTE", "TODO-PUBLICAR", "[ABOGADO]", "[VER ACTA]"]) {
    assert.equal(fuente.includes(marcador), false, marcador);
  }
  assert.equal(fuente.includes("Borrador"), false);
  assert.equal(pagina.includes("avisodeprivacidad"), true);
  assert.equal(pagina.includes('class="pagina-encabezado"'), true);
  assert.doesNotMatch(fuente, /<form\b/i);
});

function fallasMedicinaGeneral(textos) {
  const fallas = [];
  for (const { ruta, cuerpo } of textos) {
    if (contieneMedicinaGeneral(cuerpo)) fallas.push(`${ruta}: aparece «medicina general»`);
  }
  return fallas;
}

test("privacidad.ts no contiene medicina general", () => {
  const fuente = readFileSync(new URL("../src/content/privacidad.ts", import.meta.url), "utf8");
  assert.deepEqual(fallasMedicinaGeneral([{ ruta: "src/content/privacidad.ts", cuerpo: fuente }]), []);
});

test("la guarda del aviso falla si medicina general aparece en el texto", () => {
  for (const texto of ["medicina general", "Medicina General", "MEDICINA GENERAL", "Medicína Géneral", "medicina   general"]) {
    const fallas = fallasMedicinaGeneral([{ ruta: "ejemplo", cuerpo: `Atención de ${texto}.` }]);
    assert.deepEqual(fallas, ["ejemplo: aparece «medicina general»"], texto);
  }
  assert.deepEqual(fallasMedicinaGeneral([{ ruta: "ejemplo", cuerpo: "psiquiatría y psicología clínica" }]), []);
});

test("los domicilios públicos siguen en CP 29034 e interior A", () => {
  const fuente = readFileSync(new URL("../src/config/site.ts", import.meta.url), "utf8");
  const datos = readFileSync(new URL("../src/config/datos-oficiales.mjs", import.meta.url), "utf8");
  assert.match(
    datos,
    /consulta: "Av\. 15 Norte Oriente 539, interior A, col\. La Pimienta, CP 29034, Tuxtla Gutiérrez"/,
  );
  assert.match(
    datos,
    /"Av\. 15 Norte Oriente 539, interiores 2, 3, 4 y 5, col\. La Pimienta, CP 29034, Tuxtla Gutiérrez"/,
  );
  assert.match(fuente, /export const codigoPostal = "29034"/);
  assert.match(fuente, /https:\/\/maps\.app\.goo\.gl\/NmzyVXDXCXH8DWUSA/);
  assert.match(fuente, /https:\/\/maps\.app\.goo\.gl\/WGHxJALNsDszDVzG6/);
});
