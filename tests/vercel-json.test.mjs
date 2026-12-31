import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fallasModificadorEnLinea } from "../scripts/build-checks/verificar-sitio.mjs";

const json = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));

test("las rutas viejas responden 301 o 302 en routes, sin redirects ni trailingSlash", () => {
  assert.equal("redirects" in json, false);
  assert.equal("headers" in json, false);
  assert.equal("trailingSlash" in json, false);
  const rutas = json.routes ?? [];
  const esperadas = [
    ["^/[iI][nN][iI][cC][iI][oO]/?$", 301, "/"],
    ["^/[eE][sS][tT][aA][bB][iI][lL][iI][zZ][aA][cC][iI][oO][nN]/?$", 301, "/estancia-residencial"],
    ["^/[rR][eE][sS][iI][dD][eE][nN][cC][iI][aA]-[pP][uU][eE][rR][tT][aA][sS]-[aA][bB][iI][eE][rR][tT][aA][sS]/?$", 301, "/estancia-residencial"],
    ["^/[eE][rR][eE][pP]/?$", 301, "/estancia-residencial"],
    ["^/[eE][rR][pP][aA]/?$", 301, "/estancia-residencial"],
    ["^/[pP][rR][iI][vV][aA][cC][iI][dD][aA][dD]/?$", 301, "/avisodeprivacidad"],
    ["^/[hH][iI][sS][tT][oO][rR][iI][aA]/?$", 302, "/"],
    ["^/[cC][oO][nN][tT][aA][cC][tT][oO]/?$", 302, "/"],
    ["^/[bB][oO][lL][eE][tT][iI][nN]/?$", 301, "/publicaciones"],
    ["^/[bB][oO][lL][eE][tT][iI][nN]/([0-9]{4}-[0-9]{2})/?$", 301, "/publicaciones/$1"],
  ];
  for (const [indice, [src, status, destino]] of esperadas.entries()) {
    assert.equal(rutas[indice].src, src);
    assert.equal(rutas[indice].status, status);
    assert.equal(rutas[indice].headers.Location, destino);
    assert.equal(rutas[indice].headers["X-Robots-Tag"], "noindex");
    assert.equal(rutas[indice].headers["Strict-Transport-Security"], "max-age=63072000");
  }
  const barra = rutas.find((regla) => regla.status === 308);
  assert.equal(barra.src, "^/([^/\\\\%].*)/$");
  assert.equal(barra.headers.Location, "/$1");
  assert.equal("X-Robots-Tag" in barra.headers, false);
  const indiceBarra = rutas.indexOf(barra);
  const indiceHost = rutas.findIndex((regla) => regla.continue && regla.has);
  assert.ok(indiceHost !== -1 && indiceHost < indiceBarra);
  assert.ok(esperadas.length <= indiceHost);
  assert.equal(rutas.some((regla) => regla.handle === "filesystem"), true);
  const ultima = rutas.at(-1);
  assert.equal(ultima.status, 404);
  assert.equal(ultima.dest, "/404.html");
});

test("los encabezados de seguridad y el noindex de vista previa están declarados", () => {
  const rutas = json.routes ?? [];
  const generales = rutas.find(
    (regla) => regla.continue && !regla.has && !regla.status && regla.headers?.["Content-Security-Policy"],
  );
  const valores = generales.headers;
  assert.equal(valores["Strict-Transport-Security"], "max-age=63072000");
  assert.equal(valores["X-Content-Type-Options"], "nosniff");
  assert.equal(valores["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.equal(valores["X-Frame-Options"], "DENY");
  assert.equal(valores["Cross-Origin-Opener-Policy"], "same-origin");
  assert.match(valores["Permissions-Policy"] ?? "", /browsing-topics=\(\)/);
  const csp = valores["Content-Security-Policy"] ?? "";
  assert.equal(csp.includes("unsafe-inline") || csp.includes("unsafe-eval"), false);
  assert.match(csp, /form-action 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /frame-src https:\/\/www\.google\.com\/maps\/embed(?:;|$)/);
  assert.equal(csp.includes("maps.google.com"), false);
  const csps = rutas.map((regla) => regla.headers?.["Content-Security-Policy"]).filter(Boolean);
  assert.ok(csps.length >= 5);
  assert.equal(new Set(csps).size, 1);
  const vistas = rutas.filter((regla) => regla.has?.some((item) => item.type === "host"));
  const hosts = vistas.map((regla) => regla.has[0].value);
  assert.ok(hosts.includes("^(.+\\.)?vercel\\.app$"));
  assert.ok(hosts.includes("app\\.mentalcareclinic\\.com"));
  for (const vista of vistas) {
    assert.equal(vista.headers["X-Robots-Tag"], "noindex");
    assert.equal(vista.continue, true);
  }
});

test("el repositorio no conserva wrangler ni el Worker", () => {
  const listado = spawnSync("git", ["ls-files"], { encoding: "utf8" });
  assert.equal(listado.status, 0, listado.stderr);
  const restos = listado.stdout.split("\n").filter((linea) => /wrangler|worker\//.test(linea));
  assert.deepEqual(restos, []);
});

test(".env.example deja PUBLIC_INDEXAR vacío y publica la URL canónica", async () => {
  const ejemplo = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  const lineas = ejemplo.split("\n");
  const indice = lineas.indexOf("PUBLIC_INDEXAR=");
  assert.equal(
    lineas[indice - 1],
    "# PUBLIC_INDEXAR no se activa mientras www siga en Google Sites (AP-2026-11-26-10)",
  );
  assert.equal(lineas.includes("PUBLIC_SITE_URL=https://app.mentalcareclinic.com"), true);
  assert.equal(lineas.includes("PUBLIC_CHAT_ENABLED="), true);
});

test("ningún src de routes lleva un modificador en línea", () => {
  assert.deepEqual(fallasModificadorEnLinea(json.routes), []);
});

test("la guarda falla si un src trae un modificador en línea como (?i)", () => {
  const fallas = fallasModificadorEnLinea([
    { src: "(?i)^/inicio/?$" },
    { src: "^/erpa/?$" },
    { handle: "filesystem" },
  ]);
  assert.deepEqual(fallas, ["routes[0]: src contiene «(?» ((?i)^/inicio/?$)"]);
  assert.deepEqual(
    fallasModificadorEnLinea([{ has: [{ type: "host", value: "(?:.+\\.)?vercel\\.app" }] }]),
    ["routes[0]: has.value contiene «(?» ((?:.+\\.)?vercel\\.app)"],
  );
  assert.deepEqual(fallasModificadorEnLinea([{ missing: [{ type: "header", value: "(?i)no" }] }]), [
    "routes[0]: missing.value contiene «(?» ((?i)no)",
  ]);
  assert.deepEqual(fallasModificadorEnLinea([{ src: "^/(.*)$" }]), []);
});
