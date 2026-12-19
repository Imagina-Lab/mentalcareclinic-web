export const MODELO_POR_DEFECTO = "gpt-6-luna";
export const TIEMPO_MS = 15_000;
export const MAX_SALIDA = 900;

export function modeloActual(env = process.env) {
  return (env.OPENAI_MODEL ?? "").trim() || MODELO_POR_DEFECTO;
}

export function recortarVisible(texto, maximo = MAX_SALIDA) {
  const limpio = texto.replace(/<[^>]*>/g, "").trim();
  if ([...limpio].length <= maximo) return limpio;
  const corte = [...limpio].slice(0, maximo).join("");
  const punto = Math.max(corte.lastIndexOf("."), corte.lastIndexOf(" "));
  return (punto > 40 ? corte.slice(0, punto) : corte).trim();
}

function textoDeSalida(datos) {
  if (!datos || typeof datos !== "object") return "";
  if (typeof datos.output_text === "string" && datos.output_text.trim()) return datos.output_text;
  const salida = Array.isArray(datos.output) ? datos.output : [];
  const partes = [];
  for (const item of salida) {
    if (!item || typeof item !== "object") continue;
    const contenido = item.content;
    if (!Array.isArray(contenido)) continue;
    for (const bloque of contenido) {
      if (bloque && typeof bloque === "object" && typeof bloque.text === "string") {
        partes.push(bloque.text);
      }
    }
  }
  return partes.join("\n").trim();
}

export function cuerpoOpenAI(instructions, historial, mensaje, modelo) {
  const input = [
    ...historial.map((item) => ({
      role: item.rol === "usuario" ? "user" : "assistant",
      content: item.texto,
    })),
    { role: "user", content: mensaje },
  ];
  return {
    model: modelo,
    instructions,
    input,
    store: false,
    max_output_tokens: 800,
    reasoning: { effort: "none" },
  };
}

export async function pedirRespuesta(opciones) {
  const control = new AbortController();
  const tiempo = setTimeout(() => control.abort(), opciones.tiempoMs ?? TIEMPO_MS);
  try {
    const respuesta = await opciones.fetchImpl("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opciones.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        cuerpoOpenAI(opciones.instructions, opciones.historial, opciones.mensaje, opciones.modelo),
      ),
      signal: control.signal,
    });
    if (!respuesta.ok) {
      return { ok: false, codigoHttp: respuesta.status, tokensEntrada: undefined, tokensSalida: undefined };
    }
    const datos = await respuesta.json();
    const uso = datos.usage && typeof datos.usage === "object" ? datos.usage : {};
    const texto = recortarVisible(textoDeSalida(datos));
    if (!texto) {
      return {
        ok: false,
        codigoHttp: respuesta.status,
        tokensEntrada: typeof uso.input_tokens === "number" ? uso.input_tokens : undefined,
        tokensSalida: typeof uso.output_tokens === "number" ? uso.output_tokens : undefined,
      };
    }
    return {
      ok: true,
      texto,
      codigoHttp: respuesta.status,
      tokensEntrada: typeof uso.input_tokens === "number" ? uso.input_tokens : undefined,
      tokensSalida: typeof uso.output_tokens === "number" ? uso.output_tokens : undefined,
    };
  } catch {
    return { ok: false, codigoHttp: 0, tokensEntrada: undefined, tokensSalida: undefined };
  } finally {
    clearTimeout(tiempo);
  }
}
