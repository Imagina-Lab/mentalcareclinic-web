import assert from "node:assert/strict";
import test from "node:test";
import { fallasDeMarca, fallasDeTelefonos } from "../scripts/build-checks/verificar-telefonos.mjs";

const agendar = `<a href="https://wa.me/529613692795?text=Hola">Agendar en Consulta Externa: <span class="num">961 369 2795</span></a>`;

test("el 3707 pasa en cualquier página y el 2795 solo al agendar en consulta", () => {
  assert.deepEqual(
    fallasDeTelefonos([
      { ruta: "/", cuerpo: `<a href="tel:+529611003707">Llame al 961 100 3707</a>` },
      { ruta: "/consulta-externa", cuerpo: agendar },
    ]),
    [],
  );
  const fuera = fallasDeTelefonos([{ ruta: "/historia", cuerpo: agendar }]);
  assert.ok(fuera.some((falla) => falla.includes("fuera de Consulta Externa")));
  const lejos = fallasDeTelefonos([
    {
      ruta: "/consulta-externa",
      cuerpo: `<a href="https://wa.me/529613692795?text=Hola">WhatsApp</a>`,
    },
  ]);
  assert.ok(lejos.some((falla) => falla.includes("sin «agendar»")));
  const otro = fallasDeTelefonos([{ ruta: "/", cuerpo: "Llame al 961 555 1212" }]);
  assert.ok(otro.some((falla) => falla.includes("no permitido")));
});

test("Clínica AT solo pasa en /historia y clinicaat.com no pasa en ninguna", () => {
  assert.deepEqual(fallasDeMarca([{ ruta: "/historia", cuerpo: "Nació Clínica AT en Tuxtla." }]), []);
  const fuera = fallasDeMarca([{ ruta: "/", cuerpo: "Historia de Clinica AT" }]);
  assert.ok(fuera.some((falla) => falla.includes("fuera de /historia")));
  const dominio = fallasDeMarca([{ ruta: "/historia", cuerpo: "info@clinicaat.com" }]);
  assert.ok(dominio.some((falla) => falla.includes("clinicaat.com")));
});
