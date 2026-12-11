import assert from "node:assert/strict";
import test from "node:test";
import { correosAjenos } from "../scripts/build-checks/verificar-correos.mjs";

test("solo pasa info@mentalcareclinic.com", () => {
  assert.deepEqual(correosAjenos("Escriba a info@mentalcareclinic.com o mailto:info@mentalcareclinic.com."), []);
  assert.deepEqual(correosAjenos("sin correo"), []);
  assert.ok(correosAjenos("privacidad@mentalcareclinic.com").includes("privacidad@mentalcareclinic.com"));
  assert.ok(correosAjenos("info@clinicaat.com").includes("info@clinicaat.com"));
});
