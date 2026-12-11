import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { archivosConHostLocal, contieneHostLocal } from "../scripts/build-checks/verificar-localhost.mjs";

test("el verificador falla si un archivo contiene 127.0.0.1 o localhost", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "dist-local-"));
  try {
    await writeFile(path.join(dir, "limpio.html"), '<link rel="canonical" href="https://mentalcareclinic.com/">');
    assert.deepEqual(await archivosConHostLocal(dir), []);

    await writeFile(path.join(dir, "index.html"), '<link rel="canonical" href="http://127.0.0.1:43123/">');
    const conIp = await archivosConHostLocal(dir);
    assert.ok(conIp.some((archivo) => archivo.endsWith("index.html")));

    await rm(path.join(dir, "index.html"));
    await writeFile(path.join(dir, "nota.txt"), "http://localhost:4321/sitemap.xml");
    const conLocalhost = await archivosConHostLocal(dir);
    assert.ok(conLocalhost.some((archivo) => archivo.endsWith("nota.txt")));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("el verificador atrapa 0.0.0.0, [::1], 127.x.x.x y las formas escapadas", () => {
  const positivos = [
    "0.0.0.0",
    "[::1]",
    "[0:0:0:0:0:0:0:1]",
    "127.0.1.1",
    "127.1",
    "127&#46;0&#46;0&#46;1",
    "127\\u002E0\\u002E0\\u002E1",
    "http://127%2e0%2e0%2e1/",
    "%5B::1%5D",
    "http:\\\\u002F\\\\u002Flocalhost",
  ];
  for (const texto of positivos) assert.equal(contieneHostLocal(texto), true, texto);
  assert.equal(contieneHostLocal("https://mentalcareclinic.com/contacto"), false);
  assert.equal(contieneHostLocal("el host local no está escrito"), false);
});
