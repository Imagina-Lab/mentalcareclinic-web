import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const APERTURA =
  "Hola, soy LuzMar, el asistente virtual de MentalCareClinic. ¿Le gustaría que platiquemos sobre nuestros servicios o especialidades?";
const TITULO =
  "Clínica para la Salud Mental en Tuxtla Gutiérrez, Chiapas ¡Porque la salud es un bien mayor!";
const PASO2 =
  "Este es un asistente virtual; no sustituye la atención médica ni psicológica. Por favor, no comparta datos médicos ni datos personales. En caso de emergencia, llame al 911 o a la Línea de la Vida (800 911 2000). Consulte el Aviso de privacidad.";
const CONTACTO =
  "Para las Estancias Residenciales puede agendar una cita de información sin costo por WhatsApp al 961 100 3707. Para Consulta Externa (área independiente), puede agendar su cita por WhatsApp al 961 369 2795.";

function chatActivo(env = process.env) {
  return (env.PUBLIC_CHAT_ENABLED ?? "").trim() === "1";
}

function textoPlano(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([).,])/g, "$1")
    .replace(/\(\s+/g, "(")
    .trim();
}

function tieneAtributo(html, etiqueta, atributo) {
  const expresion = new RegExp(`<${etiqueta}\\b[^>]*\\b${atributo}\\b`, "i");
  return expresion.test(html);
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
  const plano = textoPlano(inicio);
  const { promptDeSistema } = await import(pathToFileURL(path.resolve("server/chat/prompt.mjs")).href);
  const prompt = promptDeSistema();

  if (!inicio.includes(`<h1>${TITULO}</h1>`)) {
    fallas.push("dist/index.html debe publicar el encabezado aprobado de Inicio");
  }
  if (!inicio.includes('href="https://mcc-plori-piloto.vercel.app"') || !plano.includes("Plori para personal administrativo")) {
    fallas.push("dist/index.html debe enlazar Plori para personal administrativo al final del pie");
  }
  if (!prompt.includes("LuzMar") || !prompt.includes("asistente virtual de MentalCareClinic")) {
    fallas.push("el system prompt debe identificar a LuzMar, asistente virtual de MentalCareClinic");
  }
  if (!/No pida datos personales ni datos médicos/.test(prompt)) {
    fallas.push("el system prompt debe prohibir pedir datos personales y datos médicos");
  }
  if (/nombre de pila/i.test(prompt)) {
    fallas.push("el system prompt no debe mencionar el nombre de pila");
  }

  if (inicio.includes('class="sr-only">{avisoChat}') || /<p class="sr-only">Este es un asistente informativo/.test(inicio)) {
    fallas.push("dist/index.html duplica el aviso del chat para lectores de pantalla");
  }
  if (/<p class="chat-aviso"/.test(inicio)) {
    fallas.push("dist/index.html todavía muestra el bloque de advertencia encima del chat");
  }
  if (!inicio.includes('href="/avisodeprivacidad"')) {
    fallas.push("dist/index.html debe enlazar el Aviso de privacidad");
  }
  if (!plano.includes("961 100 3707") || !plano.includes("961 369 2795")) {
    fallas.push("dist/index.html debe publicar los teléfonos oficiales de ambas unidades");
  }

  if (activo) {
    if (!inicio.includes("<form") || !inicio.includes("<textarea")) {
      fallas.push("con el chat activo, dist/index.html debe traer el formulario");
    }
    if (!tieneAtributo(inicio, "form", "hidden") || !tieneAtributo(inicio, "textarea", "disabled")) {
      fallas.push("con el chat activo, el formulario debe permanecer oculto y deshabilitado hasta el Paso 2");
    }
    if (!plano.includes(APERTURA) || !plano.includes("Iniciar charla")) {
      fallas.push("con el chat activo, falta el Paso 1: saludo breve y botón Iniciar charla");
    }
    const paso1 = inicio.match(/data-chat-paso="1"[\s\S]*?<\/div>/);
    if (!paso1 || /no sustituye la atención médica|datos médicos|911/.test(textoPlano(paso1[0]))) {
      fallas.push("con el chat activo, el Paso 1 no debe adelantar las advertencias");
    }
    if ((inicio.match(/data-chat-saludo/g) ?? []).length < 2) {
      fallas.push("con el chat activo, el Paso 1 y el Paso 2 deben marcarse con data-chat-saludo");
    }
    if (!inicio.includes('data-chat-paso="2"') || !inicio.includes('href="/avisodeprivacidad"')) {
      fallas.push("con el chat activo, falta el mensaje de advertencias del Paso 2");
    }
    if (!plano.includes(PASO2) || !plano.includes(CONTACTO)) {
      fallas.push("con el chat activo, el Paso 2 debe publicar los dos párrafos aprobados");
    }
    if (plano.includes("nombre de pila")) {
      fallas.push("con el chat activo, el chat no debe pedir el nombre de pila");
    }
    if (!inicio.includes('href="https://wa.me/529611003707"') || !inicio.includes('href="https://wa.me/529613692795"')) {
      fallas.push("con el chat activo, el Paso 2 debe enlazar los WhatsApp oficiales");
    }
    if (!inicio.includes('href="tel:911"') || !inicio.includes('href="tel:8009112000"') || !inicio.includes('href="/avisodeprivacidad"')) {
      fallas.push("con el chat activo, el Paso 2 debe enlazar 911, la Línea de la Vida y el Aviso de privacidad");
    }
    if (!inicio.includes("data-chat") || !inicio.includes('src="/chat-inicio.js"')) {
      fallas.push("con el chat activo, falta el módulo JS del chat");
    }
    if (!inicio.includes("<noscript") || !inicio.includes("data-chat-respaldo")) {
      fallas.push("con el chat activo, falta el respaldo sin JS");
    }
    if (/<div class="chat-caja"[^>]*\shidden/.test(inicio)) {
      fallas.push("con el chat activo, la caja no debe iniciar oculta: eso desplaza el diseño al cargar el JS");
    }
    if (!aviso.includes("2.1 Chat informativo de Inicio") || !aviso.includes("OpenAI")) {
      fallas.push("con el chat activo, el aviso debe incluir el apartado 2.1 y OpenAI");
    }
    if (!aviso.includes("LuzMar") || !aviso.includes("no solicita nombre de pila ni ningún otro dato personal")) {
      fallas.push("con el chat activo, el aviso debe identificar a LuzMar y decir que no solicita datos personales");
    }
    if (!aviso.includes("Última actualización: 30 de diciembre de 2026")) {
      fallas.push("con el chat activo, el aviso debe llevar la fecha v0.4");
    }
    if (!aviso.includes("Este sitio no tiene formularios de registro de pacientes, contacto ni expediente clínico. Los únicos formularios del sitio son la suscripción voluntaria al boletín mensual en la sección «Publicaciones» (apartado 2.2) y el de donaciones en la sección «Donaciones» (apartado 2.3).")) {
      fallas.push("con el chat activo, el aviso debe conservar la frase de canales sin formularios");
    }
  } else {
    if (/<form\b/i.test(inicio) || /<textarea\b/i.test(inicio)) {
      fallas.push("con el chat apagado, dist/index.html no debe traer formulario ni textarea");
    }
    if (inicio.includes("chat-inicio.js") || inicio.includes("data-chat-form") || inicio.includes("data-chat=")) {
      fallas.push("con el chat apagado, no debe cargarse el módulo del chat");
    }
    if (!inicio.includes("data-chat-respaldo")) {
      fallas.push("con el chat apagado, falta el respaldo con teléfonos oficiales");
    }
    if (aviso.includes("OpenAI") || aviso.includes("Chat informativo")) {
      fallas.push("con el chat apagado, el aviso no debe mencionar OpenAI ni Chat informativo");
    }
    if (!aviso.includes("Última actualización: 30 de diciembre de 2026")) {
      fallas.push("con el chat apagado, el aviso debe llevar la fecha v0.4");
    }
    if (!aviso.includes("Este sitio no tiene formularios de registro de pacientes, contacto ni expediente clínico. Los únicos formularios del sitio son la suscripción voluntaria al boletín mensual en la sección «Publicaciones» (apartado 2.2) y el de donaciones en la sección «Donaciones» (apartado 2.3).")) {
      fallas.push("con el chat apagado, el aviso debe conservar la frase de canales sin formularios");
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
