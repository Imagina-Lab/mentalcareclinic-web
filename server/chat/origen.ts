const LOCALES = new Set([
  "http://127.0.0.1:43123",
  "http://localhost:43123",
  "http://127.0.0.1:8791",
  "http://localhost:8791",
]);

function origenDeUrl(valor: string) {
  try {
    return new URL(valor).origin;
  } catch {
    return "";
  }
}

export function origenesPermitidos(request: Request, env: NodeJS.ProcessEnv = process.env) {
  const permitidos = new Set<string>();
  const host = request.headers.get("host");
  if (host) permitidos.add(`https://${host}`);
  if (env.VERCEL_BRANCH_URL) permitidos.add(`https://${env.VERCEL_BRANCH_URL}`);
  if (env.VERCEL_URL) permitidos.add(`https://${env.VERCEL_URL}`);
  if (env.CHAT_DEV_LOCAL === "1" && env.VERCEL !== "1") {
    for (const local of LOCALES) permitidos.add(local);
  }
  return permitidos;
}

export function origenPermitido(request: Request, env: NodeJS.ProcessEnv = process.env) {
  const sitio = request.headers.get("sec-fetch-site");
  if (sitio && sitio !== "same-origin") return false;
  const permitidos = origenesPermitidos(request, env);
  const origin = request.headers.get("origin");
  if (origin) return permitidos.has(origin);
  const referer = request.headers.get("referer");
  if (!referer) return false;
  const origen = origenDeUrl(referer);
  return Boolean(origen) && permitidos.has(origen);
}
