import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const estancia = readFileSync(new URL("../src/pages/estancia-residencial.astro", import.meta.url), "utf8");
const consulta = readFileSync(new URL("../src/pages/consulta-externa.astro", import.meta.url), "utf8");
const inicio = readFileSync(new URL("../src/components/Gallery.astro", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");

test("la portada de Estancia usa mcc-patio una sola vez y la galería tiene 3 tarjetas", () => {
  assert.equal(estancia.split("mcc-patio-").length - 1, 3);
  assert.equal(estancia.includes('alt="Patio de la estancia residencial con mesas, sombrillas y árboles junto a los edificios."'), true);
  assert.equal(estancia.includes('width="1600"'), true);
  assert.equal(estancia.includes('height="900"'), true);
  assert.equal(estancia.includes("mcc-patio-800.webp 800w"), true);
  assert.equal(estancia.includes("mcc-patio-1600.webp 1600w"), true);
  const fondo = estancia.slice(estancia.indexOf("pagina-encabezado__fondo"), estancia.indexOf("pagina-encabezado__velo"));
  assert.equal(fondo.includes("loading="), false);
  assert.equal(fondo.includes('decoding="async"'), true);
  assert.equal(estancia.includes('nombre: "fachada"'), true);
  assert.equal(estancia.includes("mcc-${tarjeta.nombre}-800.webp"), true);
  assert.equal(estancia.includes("mcc-${tarjeta.nombre}-480.webp 480w"), true);
  assert.equal(estancia.includes("mcc-${tarjeta.nombre}-1200.webp 1200w"), true);
  assert.equal(estancia.includes("Fachada blanca de la residencia con marcos terracota y una mesa bajo la sombrilla."), true);
  assert.equal(estancia.includes("Consultorio con sofá gris, lámpara de pie y escritorio de madera."), true);
  assert.equal(estancia.includes("Cama individual con cabecera de metal junto a una ventana con vista a los árboles."), true);
  assert.equal(estancia.includes("galeria-patio-fachada"), false);
});

test("Inicio y Consulta usan las fotos nuevas de instalaciones", () => {
  assert.equal(inicio.includes("mcc-${tarjeta.nombre}-800.webp"), true);
  assert.equal(inicio.includes("Fachada blanca de la residencia con marcos terracota y una mesa bajo la sombrilla."), true);
  assert.equal(inicio.includes("galeria-patio-fachada"), false);
  assert.equal(consulta.includes("mcc-consultorio-800.webp 800w"), true);
  assert.equal(consulta.includes("/instalaciones/mcc-consultorio-800.webp"), true);
  assert.equal(consulta.includes("consultorio-psiquiatria-01"), false);
  assert.equal(consulta.includes('alt="Consultorio con sofá gris, lámpara de pie y escritorio de madera."'), true);
});

test("el velo panorámico es un degradado y .btn sigue cerrado antes de .btn-content", () => {
  assert.equal(css.includes("filter: blur(2px)"), true);
  assert.equal(css.includes("linear-gradient"), true);
  assert.equal(css.includes("rgb(255 255 255 / 0.9)"), false);
  assert.equal(css.includes(".gallery--estancia"), false);
  const btn = css.slice(css.indexOf(".btn {"), css.indexOf(".btn-content {"));
  assert.equal(btn.includes("min-height: 48px"), true);
  assert.equal(btn.includes(".btn-content"), false);
});
