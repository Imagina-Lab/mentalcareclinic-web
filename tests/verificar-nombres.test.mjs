import assert from "node:assert/strict";
import test from "node:test";
import { fallasDeNombres } from "../scripts/build-checks/verificar-nombres.mjs";

const general = "961 100 3707";
const consulta = "961 369 2795";

test("el nombre contiene el texto visible y el número del href", () => {
  const bien = `
    <a href="tel:+529611003707" aria-label="Llame al ${general}">Llame al <span class="num">${general}</span></a>
    <a href="https://wa.me/529611003707?text=Hola" aria-label="WhatsApp a MentalCareClinic al ${general} (se abre en otra pestaña)">WhatsApp</a>
    <a href="https://wa.me/529613692795?text=Hola" aria-label="Agendar en Consulta Externa: ${consulta} (se abre en otra pestaña)">Agendar en Consulta Externa: <span class="num">${consulta}</span></a>
  `;
  assert.deepEqual(fallasDeNombres(bien), []);
  const conTexto = fallasDeNombres(
    `<a href="https://wa.me/529611003707?text=Hola.%20Quiero%20informaci%C3%B3n" aria-label="WhatsApp a MentalCareClinic al ${general} (se abre en otra pestaña)">WhatsApp</a>`,
  );
  assert.deepEqual(conTexto, []);
});

test("falla si nombra la otra unidad, falta el número o no repite el texto visible", () => {
  const unidadAjena = fallasDeNombres(
    `<a href="https://wa.me/529611003707" aria-label="WhatsApp de Estancia Residencial: ${general}">WhatsApp</a>`,
  );
  assert.ok(unidadAjena.some((falla) => falla.includes("Estancia Residencial")));

  const sinNumero = fallasDeNombres(
    `<a href="tel:+529611003707" aria-label="Llame al 961 100 3707">Llame a la clínica</a>`,
  );
  assert.ok(sinNumero.some((falla) => falla.includes("texto visible")));

  const otroNumero = fallasDeNombres(
    `<a href="tel:+529613692795" aria-label="Llame al ${general}">Llame al ${general}</a>`,
  );
  assert.ok(otroNumero.some((falla) => falla.includes("no trae el número")));

  const sinEtiqueta = fallasDeNombres(`<a href="tel:+529611003707">Llame al ${general}</a>`);
  assert.ok(sinEtiqueta.some((falla) => falla.includes("aria-label")));
});

test("la barra puede nombrar su unidad si ese texto se ve", () => {
  const html = `<a href="https://wa.me/529611003707" aria-label="MentalCareClinic - Estancia Residencial WhatsApp al ${general} (se abre en otra pestaña)"><span class="float-unit">MentalCareClinic - Estancia Residencial</span> WhatsApp</a>`;
  assert.deepEqual(fallasDeNombres(html), []);
});
