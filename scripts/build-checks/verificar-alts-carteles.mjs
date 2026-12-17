import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ALT = [
  "Ilustración de una casa de dos niveles con la puerta abierta, rodeada de plantas, en tonos azules",
  "Ilustración de una ventana en arco con luz natural y plantas, en tonos azules",
  "Ilustración de dos sillones con una mesa baja y una planta en medio, bajo una ventana en arco, en tonos azules",
  "Ilustración de dos globos de diálogo con puntos suspensivos, superpuestos sobre círculos concéntricos, en tonos azules",
];

async function main() {
  const raiz = path.resolve("dist");
  const html = [
    await readFile(path.join(raiz, "index.html"), "utf8"),
    await readFile(path.join(raiz, "consulta-externa/index.html"), "utf8"),
  ].join("\n");
  const errores = [];
  for (const texto of ALT) {
    if (!html.includes(`alt="${texto}"`)) errores.push(`falta en dist: ${texto}`);
  }
  if (html.includes("frente a frente")) errores.push("dist todavía tiene «frente a frente»");
  if (html.includes("vacíos, uno junto al otro")) errores.push("dist todavía tiene «vacíos, uno junto al otro»");
  if (html.includes("BORRADOR")) errores.push("dist todavía tiene «BORRADOR» en los carteles");
  if (errores.length) {
    console.error(`Alt de carteles (${errores.length}):`);
    for (const error of errores) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log("Los cuatro alt de Editor están en dist, sin las frases viejas.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
