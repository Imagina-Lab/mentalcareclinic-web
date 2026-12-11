import assert from "node:assert/strict";
import test from "node:test";
import { correosAjenos } from "../scripts/build-checks/verificar-correos.mjs";

test("solo pasa info@mentalcareclinic.com", () => {
  assert.deepEqual(correosAjenos("Escriba a info@mentalcareclinic.com o mailto:info@mentalcareclinic.com."), []);
  assert.deepEqual(correosAjenos("sin correo"), []);
  assert.ok(correosAjenos("privacidad@mentalcareclinic.com").includes("privacidad@mentalcareclinic.com"));
  assert.ok(correosAjenos("info@clinicaat.com").includes("info@clinicaat.com"));
});

test("atrapa el arroba escapado y deja pasar el correo oficial escapado", () => {
  const ajenos = [
    ["info&#64;otro.com", "info@otro.com"],
    ["info&commat;otro.com", "info@otro.com"],
    ["info%40otro.com", "info@otro.com"],
    ["info\\u0040otro.com", "info@otro.com"],
    ["info@<wbr>otro.com", "info@otro.com"],
  ];
  for (const [texto, correo] of ajenos) {
    assert.ok(correosAjenos(texto).includes(correo), texto);
  }
  assert.deepEqual(correosAjenos("info&#64;mentalcareclinic.com"), []);
  assert.deepEqual(correosAjenos("info%40mentalcareclinic.com"), []);
  assert.deepEqual(correosAjenos("sin arroba"), []);
});
