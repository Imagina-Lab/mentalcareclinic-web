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
  const fuera = fallasDeTelefonos([{ ruta: "/estancia-residencial", cuerpo: agendar }]);
  assert.ok(fuera.some((falla) => falla.includes("fuera de Consulta Externa")));
  const aviso = fallasDeTelefonos([{ ruta: "/avisodeprivacidad", cuerpo: agendar }]);
  assert.ok(aviso.some((falla) => falla.includes("aviso")));
  assert.deepEqual(
    fallasDeTelefonos([
      { ruta: "/publicaciones/2026-12", cuerpo: `<p>Consulta Externa, WhatsApp 961 369 2795.</p>` },
    ]),
    [],
  );
  assert.deepEqual(
    fallasDeTelefonos([
      {
        ruta: "/publicaciones/2026-12",
        cuerpo: `<p>Ostinelli y cols. · The BMJ · 10.1136/bmj-2026-100600</p><a href="https://www.bmj.com/content/394/bmj-2026-100600">BMJ</a>`,
      },
    ]),
    [],
  );
  const saludo = fallasDeTelefonos([
    {
      ruta: "/",
      cuerpo: `<div data-chat-saludo><p>Para Consulta Externa puede agendar su cita por WhatsApp al 961 369 2795.</p></div>`,
    },
  ]);
  assert.deepEqual(saludo, []);
  const respaldo = fallasDeTelefonos([
    {
      ruta: "/",
      cuerpo: `<div data-chat-respaldo><a href="https://wa.me/529613692795">Agendar en Consulta Externa: 961 369 2795</a></div>`,
    },
  ]);
  assert.deepEqual(respaldo, []);
  const fueraDeMarca = fallasDeTelefonos([
    { ruta: "/", cuerpo: `<p>Para Consulta Externa puede agendar su cita al 961 369 2795.</p>` },
  ]);
  assert.ok(fueraDeMarca.some((falla) => falla.includes("dentro del saludo del chat o del respaldo")));
  const fueraDelBloque = fallasDeTelefonos([
    {
      ruta: "/",
      cuerpo: `<div data-chat-respaldo><p>Escriba por WhatsApp.</p></div><p>Para Consulta Externa puede agendar su cita al 961 369 2795.</p>`,
    },
  ]);
  assert.ok(fueraDelBloque.some((falla) => falla.includes("dentro del saludo del chat o del respaldo")));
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

test("cada formato escondido del 2795 falla fuera de consulta y el 3707 equivalente pasa", () => {
  const escondidos = [
    "(961) 369-2795",
    "(961)3692795",
    "961-369-27-95",
    "961 <span>369</span> 2795",
    "961&nbsp;369&nbsp;2795",
    "961\u2011369\u20112795",
    "tel:+52%20961%20369%202795",
    "https://api.whatsapp.com/send?phone=529613692795",
    "whatsapp://send?phone=529613692795",
    "\\u002B52 961 369 2795",
    "+52 1 961 369 2795",
  ];
  for (const cuerpo of escondidos) {
    const falla = fallasDeTelefonos([{ ruta: "/estancia-residencial", cuerpo }]);
    assert.ok(falla.some((item) => item.includes("961 369 2795") || item.includes("9613692795")), cuerpo);
  }

  const permitidos = [
    "tel:+52%20961%20100%203707",
    "https://api.whatsapp.com/send?phone=529611003707",
    "whatsapp://send?phone=529611003707",
    "+52 1 961 100 3707",
    "961 100 3707",
  ];
  for (const cuerpo of permitidos) {
    assert.deepEqual(fallasDeTelefonos([{ ruta: "/", cuerpo }]), [], cuerpo);
  }

  const conAgendar = fallasDeTelefonos([
    {
      ruta: "/consulta-externa",
      cuerpo: `<a href="tel:+52%20961%20369%202795">Agendar en Consulta Externa: 961 369 2795</a>`,
    },
  ]);
  assert.deepEqual(conAgendar, []);
});

test("Clínica AT y clinicaat.com no se publican", () => {
  const fuera = fallasDeMarca([{ ruta: "/", cuerpo: "Historia de Clinica AT" }]);
  assert.ok(fuera.some((falla) => falla.includes("no se publica")));
  const dominio = fallasDeMarca([{ ruta: "/", cuerpo: "info@clinicaat.com" }]);
  assert.ok(dominio.some((falla) => falla.includes("clinicaat.com")));
});

test("la marca atrapa entidades, etiquetas y A.T., y no «clínica atiende»", () => {
  const positivos = [
    "Clínica&nbsp;AT",
    "Clínica <b>AT</b>",
    "Clínica A.T.",
    "Clinica_AT",
    "Cl&iacute;nica AT",
  ];
  for (const cuerpo of positivos) {
    const falla = fallasDeMarca([{ ruta: "/", cuerpo }]);
    assert.ok(falla.some((item) => item.includes("no se publica")), cuerpo);
  }
  assert.deepEqual(fallasDeMarca([{ ruta: "/", cuerpo: "La clínica atiende de lunes a viernes." }]), []);
  assert.deepEqual(fallasDeMarca([{ ruta: "/", cuerpo: "Clínica Atención continua." }]), []);
  const sitemap = fallasDeMarca([
    { ruta: "/sitemap.xml", cuerpo: "<urlset><url><loc>https://mentalcareclinic.com/</loc></url></urlset> Clínica AT" },
  ]);
  assert.ok(sitemap.some((item) => item.includes("no se publica")));
  const json = fallasDeMarca([{ ruta: "/", cuerpo: '<script type="application/ld+json">{"name":"Clínica AT"}</script>' }]);
  assert.ok(json.some((item) => item.includes("no se publica")));
});
