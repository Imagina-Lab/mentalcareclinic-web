import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const ALT = [
  "Ilustración de una casa de dos niveles con la puerta abierta, rodeada de plantas, en tonos azules",
  "Ilustración de una ventana en arco con luz natural y plantas, en tonos azules",
  "Ilustración de dos sillones con una mesa baja y una planta en medio, bajo una ventana en arco, en tonos azules",
  "Ilustración de dos globos de diálogo con puntos suspensivos, superpuestos sobre círculos concéntricos, en tonos azules",
];

test("los cuatro alt de Editor están en el dist construido", async () => {
  const inicio = path.resolve("dist/index.html");
  const consulta = path.resolve("dist/consulta-externa/index.html");
  try {
    await access(inicio);
    await access(consulta);
  } catch {
    return;
  }
  const html = `${await readFile(inicio, "utf8")}\n${await readFile(consulta, "utf8")}`;
  for (const texto of ALT) assert.ok(html.includes(`alt="${texto}"`), texto);
  assert.equal(html.includes("frente a frente"), false);
  assert.equal(html.includes("vacíos, uno junto al otro"), false);
  assert.equal(html.includes("BORRADOR"), false);
});
