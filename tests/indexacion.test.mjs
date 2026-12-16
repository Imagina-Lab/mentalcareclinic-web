import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { errorDeIndexacion, URL_CANONICA_FIJA, URL_INDEXABLE } from "../scripts/sitio-url.mjs";

function entorno(base) {
  const env = { ...process.env, ...base };
  for (const clave of Object.keys(base)) {
    if (base[clave] === undefined) delete env[clave];
  }
  return env;
}

function construir(variables) {
  return spawnSync("npm", ["run", "build"], {
    encoding: "utf8",
    env: entorno(variables),
    timeout: 180000,
  });
}

test("PUBLIC_INDEXAR=1 solo acepta la URL de www", () => {
  assert.equal(
    errorDeIndexacion({ PUBLIC_INDEXAR: "1", PUBLIC_SITE_URL: URL_INDEXABLE }),
    "",
  );
  assert.equal(errorDeIndexacion({ PUBLIC_INDEXAR: "", PUBLIC_SITE_URL: "https://app.mentalcareclinic.com" }), "");
  assert.equal(errorDeIndexacion({ PUBLIC_INDEXAR: "0", PUBLIC_SITE_URL: "https://app.mentalcareclinic.com" }), "");
  const app = errorDeIndexacion({
    PUBLIC_INDEXAR: "1",
    PUBLIC_SITE_URL: "https://app.mentalcareclinic.com",
  });
  assert.match(app, new RegExp(URL_INDEXABLE.replace(/[.]/g, "\\.")));
  assert.match(app, /app\.mentalcareclinic\.com/);
  assert.match(app, /Google Sites/);
});

test("indexar con www deja el HTML indexable y la guarda frena producción", async () => {
  const resultado = construir({
    VERCEL_ENV: "production",
    PUBLIC_INDEXAR: "1",
    PUBLIC_SITE_URL: URL_INDEXABLE,
  });
  const salida = `${resultado.stdout}\n${resultado.stderr}`;
  assert.notEqual(resultado.status, 0, salida);
  assert.match(salida, /Marcadores de publicación/);
  assert.match(salida, /consulta-externa\/index\.html/);
  assert.match(salida, /\[BORRADOR/);
  const html = await readFile("dist/index.html", "utf8");
  const robots = await readFile("dist/robots.txt", "utf8");
  assert.match(html, /<meta name="robots" content="index, follow">/);
  assert.match(html, /https:\/\/www\.mentalcareclinic\.com\/"/);
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Sitemap: https:\/\/www\.mentalcareclinic\.com\/sitemap\.xml/);
  assert.doesNotMatch(robots, /Disallow: \//);
});

test("indexar con app da 1", () => {
  const resultado = construir({
    VERCEL_ENV: "production",
    PUBLIC_INDEXAR: "1",
    PUBLIC_SITE_URL: "https://app.mentalcareclinic.com",
  });
  assert.notEqual(resultado.status, 0);
  const salida = `${resultado.stdout}\n${resultado.stderr}`;
  assert.match(salida, /https:\/\/www\.mentalcareclinic\.com/);
  assert.match(salida, /app\.mentalcareclinic\.com/);
});

test("la vista previa sin PUBLIC_SITE_URL usa el dominio fijo y noindex", async () => {
  const resultado = construir({
    VERCEL_ENV: "preview",
    PUBLIC_SITE_URL: undefined,
    PUBLIC_INDEXAR: undefined,
  });
  assert.equal(resultado.status, 0, `${resultado.stdout}\n${resultado.stderr}`);
  const html = await readFile("dist/index.html", "utf8");
  assert.match(html, new RegExp(URL_CANONICA_FIJA.replace(/[.]/g, "\\.")));
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(html, /127\.0\.0\.1|localhost/);
  assert.doesNotMatch(html, /content="index, follow"/);
});

test("sin indexar con app deja noindex y la guarda frena producción", async () => {
  const resultado = construir({
    VERCEL_ENV: "production",
    PUBLIC_INDEXAR: "0",
    PUBLIC_SITE_URL: "https://app.mentalcareclinic.com",
  });
  const salida = `${resultado.stdout}\n${resultado.stderr}`;
  assert.notEqual(resultado.status, 0, salida);
  assert.match(salida, /Marcadores de publicación/);
  assert.match(salida, /consulta-externa\/index\.html/);
  assert.match(salida, /\[BORRADOR/);
  const html = await readFile("dist/index.html", "utf8");
  const robots = await readFile("dist/robots.txt", "utf8");
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(robots, /Disallow: \//);
  assert.doesNotMatch(html, /content="index, follow"/);
});
