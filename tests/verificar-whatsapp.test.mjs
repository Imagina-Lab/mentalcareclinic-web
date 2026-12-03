import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { revisarWhatsapp } from "../scripts/build-checks/verificar-whatsapp.mjs";

const DOMICILIOS =
  "Av. 15 Norte Oriente 539, interior A, col. La Pimienta, CP 29037, Tuxtla Gutiérrez " +
  "Av. 15 Norte Oriente 539, interiores 2, 3, 4 y 5, col. La Pimienta, CP 29037, Tuxtla Gutiérrez";

const FUENTE = `
  whatsapp: { display: "961 369 2795", waNumero: "529613692795" },
  whatsapp: { display: "961 100 3707", waNumero: "529611003707" },
`;

function json(puntos) {
  return `<script type="application/ld+json">${JSON.stringify({ "@graph": puntos })}</script>`;
}

function punto(nombre, numero) {
  return {
    "@type": "ContactPoint",
    name: nombre,
    telephone: `+${numero}`,
    url: `https://wa.me/${numero}`,
  };
}

function pagina(ruta, extra) {
  return {
    ruta,
    cuerpo: `<html><main>${DOMICILIOS}</main><footer class="site-footer">${DOMICILIOS}</footer>${extra}</html>`,
  };
}

function paginaCon(ruta, { principal = "", pie = "" } = {}) {
  return {
    ruta,
    cuerpo: `<html><main>${DOMICILIOS}${principal}</main><footer class="site-footer">${DOMICILIOS}${pie}</footer></html>`,
  };
}

function parrafoLegal() {
  const fuente = readFileSync(new URL("../src/content/privacidad.ts", import.meta.url), "utf8");
  const coincidencia = fuente.match(/"(El amor lo-cura todo, A\.C\..*)"/);
  assert.ok(coincidencia, "falta el párrafo del domicilio legal");
  return coincidencia[1];
}

const consulta = pagina(
  "/consulta-externa",
  `<a href="https://wa.me/529613692795?text=Hola" data-track="whatsapp" data-unidad="consulta">WhatsApp</a>
   <a href="tel:+529613692795" data-unidad="consulta">Llame</a>
   ${json([punto("MentalCareClinic - Consulta Externa", "529613692795")])}`,
);

const residencia = pagina(
  "/residencia-puertas-abiertas",
  `<a href="https://wa.me/529611003707?text=Hola" data-track="whatsapp" data-unidad="residencial">WhatsApp</a>
   <a href="tel:+529611003707" data-unidad="residencial">Llame</a>
   ${json([punto("MentalCareClinic - Estancia Residencial", "529611003707")])}`,
);

const ambas = pagina(
  "/",
  `<a href="https://wa.me/529613692795?text=Hola" data-track="whatsapp" data-unidad="consulta">WhatsApp</a>
   <a href="tel:+529613692795" data-unidad="consulta">Llame</a>
   <a href="https://wa.me/529611003707?text=Hola" data-track="whatsapp" data-unidad="residencial">WhatsApp</a>
   <a href="tel:+529611003707" data-unidad="residencial">Llame</a>
   ${json([
     punto("MentalCareClinic - Consulta Externa", "529613692795"),
     punto("MentalCareClinic - Estancia Residencial", "529611003707"),
   ])}`,
);

test("un sitio de juguete con los dos números y los domicilios pasa", () => {
  const fallas = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [consulta, residencia, ambas, pagina("/contacto", ambas.cuerpo.replace("<html>", ""))],
  });
  assert.deepEqual(fallas, []);
});

test("falla si el HTML trae 593, otro domicilio, la razón social o el número de la otra unidad", () => {
  const con593 = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [{ ruta: "/consulta-externa", cuerpo: consulta.cuerpo + " 593," }],
  });
  assert.ok(con593.some((falla) => falla.includes("593")));
  const hash = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [{ ruta: "/consulta-externa", cuerpo: consulta.cuerpo + " BWkc593MrgM " }],
  });
  assert.equal(
    hash.some((falla) => falla.includes("593")),
    false,
  );

  for (const texto of ["29034", "29010", "interior 1", "Sumidero", "Calzada"]) {
    const fallas = revisarWhatsapp({
      fuente: FUENTE,
      archivos: [{ ruta: "/consulta-externa", cuerpo: consulta.cuerpo + texto }],
    });
    assert.ok(fallas.some((falla) => falla.includes(texto)), texto);
  }

  const otro = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [{ ruta: "/", cuerpo: ambas.cuerpo + "interiores 2, 3 y 4" }],
  });
  assert.ok(otro.some((falla) => falla.includes("interiores 2, 3 y 4")));

  const razon = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [{ ruta: null, cuerpo: "El amor lo-cura todo, A.C." }],
  });
  assert.ok(razon.some((falla) => falla.includes("El amor lo-cura todo")));
  assert.ok(razon.some((falla) => falla.includes("A.C.")));

  const cruzado = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [{ ruta: "/residencia-puertas-abiertas", cuerpo: residencia.cuerpo + "961 369 2795" }],
  });
  assert.ok(cruzado.some((falla) => falla.includes("2795")));

  const consultaAjena = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [{ ruta: "/consulta-externa", cuerpo: consulta.cuerpo.replace("529613692795", "529611003707") }],
  });
  assert.ok(consultaAjena.some((falla) => falla.includes("3707") || falla.includes("no coincide")));
});

test("falla si un wa.me no lleva data-unidad, no lleva 52 o el waNumero de site.ts cambia", () => {
  const sinDato = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [
      pagina(
        "/consulta-externa",
        `<a href="https://wa.me/529613692795?text=Hola" data-track="whatsapp">WhatsApp</a>
         <a href="tel:+529613692795" data-unidad="consulta">Llame</a>
         ${json([punto("MentalCareClinic - Consulta Externa", "529613692795")])}`,
      ),
    ],
  });
  assert.ok(sinDato.some((falla) => falla.includes("data-unidad")));

  const sin52 = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [
      pagina(
        "/residencia-puertas-abiertas",
        `<a href="https://wa.me/9611003707" data-track="whatsapp" data-unidad="residencial">WhatsApp</a>
         <a href="tel:+529611003707" data-unidad="residencial">Llame</a>
         ${json([punto("MentalCareClinic - Estancia Residencial", "529611003707")])}`,
      ),
    ],
  });
  assert.ok(sin52.some((falla) => falla.includes("52")));

  const fuente = revisarWhatsapp({ fuente: `waNumero: "529600000000"`, archivos: [] });
  assert.ok(fuente.some((falla) => falla.includes("waNumero")));
});

test("29010, Sumidero, Calzada, interior 1 y 29034 solo pasan en el cuerpo de /privacidad", () => {
  const terminos = ["29010", "Sumidero", "Calzada", "interior 1", "29034"];
  for (const texto of terminos) {
    const enPrivacidad = revisarWhatsapp({
      fuente: FUENTE,
      archivos: [paginaCon("/privacidad", { principal: texto })],
    });
    assert.equal(
      enPrivacidad.some((falla) => falla.includes(texto)),
      false,
      texto,
    );

    const enContacto = revisarWhatsapp({
      fuente: FUENTE,
      archivos: [paginaCon("/contacto", { principal: texto })],
    });
    assert.ok(
      enContacto.some((falla) => falla.includes(texto) && !falla.includes("en el pie")),
      texto,
    );

    const enOtra = revisarWhatsapp({
      fuente: FUENTE,
      archivos: [paginaCon("/consulta-externa", { principal: texto })],
    });
    assert.ok(enOtra.some((falla) => falla.includes(texto)), texto);

    const enPie = revisarWhatsapp({
      fuente: FUENTE,
      archivos: [paginaCon("/privacidad", { pie: texto })],
    });
    assert.ok(
      enPie.some((falla) => falla.includes(texto) && falla.includes("en el pie")),
      texto,
    );

    const enPieDeContacto = revisarWhatsapp({
      fuente: FUENTE,
      archivos: [paginaCon("/", { pie: texto })],
    });
    assert.ok(
      enPieDeContacto.some((falla) => falla.includes(texto) && falla.includes("en el pie")),
      texto,
    );
  }

  const borrador = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [paginaCon("/aviso-de-privacidad", { principal: "Calzada al Sumidero, C.P. 29010" })],
  });
  assert.ok(borrador.some((falla) => falla.includes("Sumidero")));
  assert.ok(borrador.some((falla) => falla.includes("29010")));

  const otroProhibido = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [paginaCon("/privacidad", { principal: " 593," })],
  });
  assert.ok(otroProhibido.some((falla) => falla.includes("593")));
});

test("el párrafo legal del aviso solo pasa en el cuerpo de /privacidad", () => {
  const parrafo = parrafoLegal();
  const enPrivacidad = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [paginaCon("/privacidad", { principal: parrafo })],
  });
  assert.deepEqual(enPrivacidad, []);

  for (const ruta of ["/contacto", "/", "/consulta-externa"]) {
    const fallas = revisarWhatsapp({
      fuente: FUENTE,
      archivos: [paginaCon(ruta, { principal: parrafo })],
    });
    assert.ok(fallas.some((falla) => falla.includes("Sumidero")), ruta);
    assert.ok(fallas.some((falla) => falla.includes("29010")), ruta);
    assert.ok(fallas.some((falla) => falla.includes("El amor lo-cura todo")), ruta);
  }

  const enPie = revisarWhatsapp({
    fuente: FUENTE,
    archivos: [paginaCon("/privacidad", { pie: parrafo })],
  });
  assert.ok(enPie.some((falla) => falla.includes("Sumidero") && falla.includes("en el pie")));
  assert.ok(enPie.some((falla) => falla.includes("A.C.") && falla.includes("en el pie")));
});
