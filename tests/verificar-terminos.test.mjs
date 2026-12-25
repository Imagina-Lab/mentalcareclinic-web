import assert from "node:assert/strict";
import test from "node:test";
import { fallasDeTerminos } from "../scripts/build-checks/verificar-terminos.mjs";

test("las dos citas clínicas pasan solo en /publicaciones/2026-12", () => {
  const citas =
    "En dos hospitales psiquiátricos mexicanos, un equipo reconstruyó la historia. hospitalizaciones psiquiátricas prolongadas.";
  assert.deepEqual(fallasDeTerminos([{ ruta: "/publicaciones/2026-12", cuerpo: citas }]), []);
  const otra = fallasDeTerminos([{ ruta: "/publicaciones", cuerpo: citas }]);
  assert.ok(otra.some((falla) => falla.includes("psiquiatría adjetiva")));
  const erep = fallasDeTerminos([
    { ruta: "/publicaciones/2026-12", cuerpo: "Estancia psiquiátrica EREP" },
  ]);
  assert.ok(erep.some((falla) => falla.includes("psiquiatría adjetiva")));
});
