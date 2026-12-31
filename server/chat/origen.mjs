const LOCALES = new Set([
  "http://127.0.0.1:43123",
  "http://localhost:43123",
  "http://127.0.0.1:8791",
  "http://localhost:8791",
  "http://127.0.0.1:8797",
  "http://localhost:8797",
]);

function origenDeUrl(valor) {
  try {
    return new URL(valor).origin;
  } catch {
    return "";
  }
}

export function origenesPermitidos(request, env = process.env) {
  const permitidos = new Set();
  const host = request.headers.get("host");
  if (host) permitidos.add(`https://${host.toLowerCase()}`);
  if (env.VERCEL_BRANCH_URL) permitidos.add(`https://${env.VERCEL_BRANCH_URL.toLowerCase()}`);
  if (env.VERCEL_URL) permitidos.add(`https://${env.VERCEL_URL.toLowerCase()}`);
  if (env.CHAT_DEV_LOCAL === "1" && env.VERCEL !== "1") {
    for (const local of LOCALES) permitidos.add(local);
    if (host) permitidos.add(`http://${host.toLowerCase()}`);
  }
  return permitidos;
}

export function origenPermitido(request, env = process.env) {
  const sitio = request.headers.get("sec-fetch-site");
  if (sitio && sitio !== "same-origin") return false;
  const permitidos = origenesPermitidos(request, env);
  const origin = request.headers.get("origin");
  if (origin) return permitidos.has(origin.toLowerCase());
  const referer = request.headers.get("referer");
  if (!referer) return false;
  const origen = origenDeUrl(referer);
  return Boolean(origen) && permitidos.has(origen.toLowerCase());
}
