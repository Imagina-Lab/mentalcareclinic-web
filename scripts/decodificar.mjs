const NOMBRES = {
  nbsp: "\u00a0",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  commat: "@",
  iacute: "í",
  aacute: "á",
  eacute: "é",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  uuml: "ü",
};

/** Entidades HTML, %XX, \\uXXXX y \\xXX. Varias pasadas por si vienen anidadas. */
export function decodificar(texto) {
  let actual = String(texto ?? "");
  actual = actual.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
  actual = actual.replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
  actual = actual.replace(/\\(?=[.[\]/])/g, "");
  for (let i = 0; i < 2; i += 1) {
    const siguiente = actual.replace(/%([0-9a-fA-F]{2})/g, (todo, hex) => {
      try {
        return decodeURIComponent(`%${hex}`);
      } catch {
        return todo;
      }
    });
    if (siguiente === actual) break;
    actual = siguiente;
  }
  for (let i = 0; i < 3; i += 1) {
    const siguiente = actual.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (todo, cuerpo) => {
      if (cuerpo[0] === "#") {
        const codigo =
          cuerpo[1].toLowerCase() === "x" ? parseInt(cuerpo.slice(2), 16) : parseInt(cuerpo.slice(1), 10);
        return Number.isFinite(codigo) ? String.fromCodePoint(codigo) : todo;
      }
      return NOMBRES[cuerpo.toLowerCase()] ?? todo;
    });
    if (siguiente === actual) break;
    actual = siguiente;
  }
  return actual;
}
