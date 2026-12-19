import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const AVISO =
  "Este es un asistente informativo automatizado; no sustituye la atención médica ni psicológica. Por favor, no escriba datos médicos, síntomas, diagnósticos ni datos de otras personas. En caso de emergencia, no use este chat: llame al 911 o a la Línea de la Vida (800 911 2000). Consulte el Aviso de privacidad.";
const SALUDO_1 =
  "Hola. Soy el asistente virtual automatizado de MentalCareClinic y le brindo información general sobre nuestros servicios.";
const SALUDO_2 = "¿Con qué nombre de pila puedo dirigirme a usted?";

function chatActivo(env = process.env) {
  return (env.PUBLIC_CHAT_ENABLED ?? "").trim() === "1";
}

function textoPlano(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function walk(dir) {
  const entradas = await readdir(dir, { withFileTypes: true });
  const archivos = [];
  for (const entrada of entradas) {
    const completo = path.join(dir, entrada.name);
    if (entrada.isDirectory()) archivos.push(...(await walk(completo)));
    else archivos.push(completo);
  }
  return archivos;
}

async function main() {
  const raiz = path.resolve("dist");
  const fallas = [];
  const inicio = await readFile(path.join(raiz, "index.html"), "utf8");
  const aviso = await readFile(path.join(raiz, "avisodeprivacidad/index.html"), "utf8");
  const activo = chatActivo();

  const avisoVisible = textoPlano(inicio).replace(/\s+([).,])/g, "$1").replace(/([(])\s+/g, "$1");
  if (!avisoVisible.includes(AVISO)) {
    fallas.push("dist/index.html no trae el aviso de Editor");
  }
  if (inicio.includes('class="sr-only">{avisoChat}') || /<p class="sr-only">Este es un asistente informativo/.test(inicio)) {
    fallas.push("dist/index.html duplica el aviso del chat para lectores de pantalla");
  }

  if (activo) {
    if (!inicio.includes("<form") || !inicio.includes("<textarea")) {
      fallas.push("con el chat activo, dist/index.html debe traer el formulario");
    }
    if (!textoPlano(inicio).includes(SALUDO_1) || !textoPlano(inicio).includes(SALUDO_2)) {
      fallas.push("con el chat activo, falta el primer mensaje del asistente");
    }
    if (!inicio.includes("data-chat") || !inicio.includes('src="/chat-inicio.js"')) {
      fallas.push("con el chat activo, falta el módulo JS del chat");
    }
    if (!aviso.includes("2.1 Chat informativo de Inicio") || !aviso.includes("OpenAI")) {
      fallas.push("con el chat activo, el aviso debe incluir el apartado 2.1 y OpenAI");
    }
  } else {
    if (/<form\b/i.test(inicio) || /<textarea\b/i.test(inicio)) {
      fallas.push("con el chat apagado, dist/index.html no debe traer formulario ni textarea");
    }
    if (inicio.includes("chat-inicio.js") || inicio.includes("data-chat-form")) {
      fallas.push("con el chat apagado, no debe cargarse el módulo del chat");
    }
    if (aviso.includes("OpenAI") || aviso.includes("Chat informativo")) {
      fallas.push("con el chat apagado, el aviso no debe mencionar OpenAI ni Chat informativo");
    }
  }

  for (const archivo of await walk(raiz)) {
    const ext = path.extname(archivo);
    if (![".html", ".js", ".css", ".xml", ".txt", ".json", ".svg"].includes(ext)) continue;
    const cuerpo = await readFile(archivo, "utf8");
    if (cuerpo.includes("OPENAI_API_KEY") || cuerpo.includes("api.openai.com") || cuerpo.includes("sk-")) {
      fallas.push(`${path.relative(raiz, archivo)}: contiene un secreto o destino de OpenAI`);
    }
  }

  if (fallas.length) {
    console.error(`Chat (${fallas.length}):`);
    for (const falla of fallas) console.error(`- ${falla}`);
    process.exit(1);
  }
  console.log(`Chat coherente con PUBLIC_CHAT_ENABLED=${activo ? "1" : "apagado"}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
