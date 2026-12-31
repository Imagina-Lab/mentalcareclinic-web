# MentalCareClinic

Sitio estático de MentalCareClinic, clínica de salud mental en Tuxtla Gutiérrez, Chiapas. En esta rama tiene cuatro pestañas: Inicio, Estancia Residencial, Consulta Externa y Publicaciones. El aviso de privacidad se publica en `/avisodeprivacidad`.

El sitio de ejemplo de la agencia: pocas piezas, carga rápido y se actualiza editando archivos de texto. No usa base de datos ni un framework en el navegador.

## Cómo verlo en local

Requiere Node.js 22 o superior.

```bash
npm install
npm run dev
```

Abre http://127.0.0.1:43123

Para la versión que se publica (imágenes ya optimizadas):

```bash
npm run build
npm run preview
```

`npm run build` deja el sitio en `dist/` y corre la verificación en Node: marcadores, enlaces internos, canónicas y `vercel.json`. Las pruebas con Chrome (`npm run test:e2e`) no forman parte del build.

## Dónde se edita cada cosa

| Qué cambiar | Archivo |
| --- | --- |
| Teléfono, WhatsApp, correo, dirección, redes, mapas, IDs de analítica | `src/config/site.ts` |
| Bandera del chat | `src/config/chat.ts` |
| Textos de inicio | `src/content/home.ts` |
| Textos del chat | `src/content/chat.ts` |
| Estancia Residencial | `src/content/estancia-residencial.ts` |
| Consulta externa | `src/content/consulta.ts` |
| Aviso de privacidad | `src/content/privacidad.ts` |
| Colores y tipografía | `src/styles/global.css` |
| Rutas viejas | `vercel.json` |

El teléfono general de la clínica es `961 100 3707` (`tel:+529611003707`, WhatsApp `https://wa.me/529611003707`). El `961 369 2795` se publica en `/consulta-externa`, con el rótulo «Agendar en Consulta Externa», y en el saludo del chat de Inicio cuando el chat está encendido.

## Chat informativo

`PUBLIC_CHAT_ENABLED` está apagada por defecto. Solo el valor `1` enciende el chat en el build.

- Apagado: Inicio muestra el aviso de Editor y una tarjeta para escribir por WhatsApp al `961 100 3707`. No hay formulario ni llamada a `/api/chat`.
- Encendido (`PUBLIC_CHAT_ENABLED=1`): el aviso queda encima del chat, el primer mensaje del asistente se pinta en HTML y el navegador habla con `POST /api/chat`. El apartado 2.1 del aviso de privacidad solo aparece en este modo.

Esta rama deja el contrato del cliente. El endpoint `POST /api/chat` lo añade Backend.

## Vercel (sin desplegar sin AP)

No hay credenciales en este repositorio y este cambio no conecta el proyecto a Vercel, no crea el subdominio y no toca el DNS. `vercel.json` es la única fuente de redirecciones y encabezados. No se despliega desde aquí: hace falta una AP de Pedro.

1. Compilar: `npm run build`. La salida queda en `dist/`. El build solo usa Node. Chrome corre en `npm run test:e2e` y en GitHub Actions.
2. La URL canónica sale de `PUBLIC_SITE_URL`. AP-2026-11-26-10 la fija en `https://app.mentalcareclinic.com` (está en `.env.example` y en el CI, en claro). En local y en una vista previa de Vercel (`VERCEL_ENV=preview`) sin esa variable, el build usa `https://mentalcareclinic.com` y sigue en noindex. No publica `127.0.0.1` ni `localhost`. Con `VERCEL_ENV=production` y sin URL, el build sale con error.
3. Las rutas viejas responden desde `routes` en `vercel.json`, con clases de caracteres para mayúsculas y con o sin barra final:
   - `/inicio` → `301` `/`
   - `/estabilizacion`, `/residencia-puertas-abiertas`, `/erep`, `/erpa` → `301` `/estancia-residencial`
   - `/privacidad` → `301` `/avisodeprivacidad`
   - `/historia` y `/contacto` → `302` `/`
   - `/boletin` → `301` `/publicaciones`
   - `/boletin/2026-12` → `301` `/publicaciones/2026-12`
   La barra final de las demás rutas es una 308 a la ruta sin barra.
4. Los siete encabezados de seguridad van en cada redirección, en la 308 y en la regla `continue` de las respuestas 200 y 404. La CSP la escribe `scripts/csp.mjs`. Las redirecciones llevan además `X-Robots-Tag: noindex`. En un host `*.vercel.app` o `app.mentalcareclinic.com` ese `noindex` se suma también a la 308, al 200 y al 404.
5. `robots.txt` y `sitemap.xml` se generan en el build. El sitemap sale de `rutasPublicas`. Mientras `PUBLIC_INDEXAR` no sea `1` en un build de producción, todas las páginas llevan `noindex` y `robots.txt` queda en `Disallow: /`.

## Vista previa

En local, `scripts/servir.mjs` lee `vercel.json` y simula las redirecciones, la barra final y los encabezados. Lo cubren `scripts/verificar-redirects.mjs` y `scripts/recorridos.mjs`, dentro de `npm run test:e2e`.

La indexación sigue apagada (AP-2026-11-26-10). Solo un build con `VERCEL_ENV=production` y `PUBLIC_INDEXAR=1` quita el `noindex`, y ese valor no se carga sin una AP de Pedro.

## Analítica (solo GA4, con consentimiento)

Por defecto no se carga nada: `.env.example` deja `PUBLIC_GA4_ID` vacío y el repositorio no guarda ningún ID. No hay píxel de Meta, remarketing ni otras etiquetas.

Si el ID es válido, un aviso de cookies ofrece Aceptar y Rechazar. El mapa de Inicio no se carga hasta que usted pulsa «Mostrar mapa».

## Rutas

| Ruta | Página |
| --- | --- |
| `/` | Inicio: título, chat o WhatsApp, fotos de instalaciones, contacto y mapa |
| `/estancia-residencial` | Estancia Residencial y sus cuatro modalidades |
| `/consulta-externa` | Consulta Externa |
| `/publicaciones` | Archivo del boletín y suscripción simulada |
| `/publicaciones/2026-12` | Edición de diciembre de 2026 |
| `/avisodeprivacidad` | Aviso de privacidad provisional v0.2 |
| `/404` | Página no encontrada |

El mapa de Inicio no se incrusta hasta que usted pulsa «Mostrar mapa». El iframe usa `https://www.google.com/maps/embed` con un pin compartido en 16.76675, -93.10910 y zoom 18, sin API key. También hay enlaces directos a Google Maps de cada unidad.

## Fotos que se publican

La galería de Inicio muestra solo tres fotos de instalaciones: patio y fachada, consultorio y dormitorio común. No se publican fotos con pacientes.

## Pendiente de la clave de publicación

www.mentalcareclinic.com sigue hoy en Google Sites. Este cambio no altera el DNS, no conecta Vercel y no toca Google Sites.

Hoy el build lleva `PUBLIC_SITE_URL=https://app.mentalcareclinic.com` y `PUBLIC_INDEXAR` vacío. Con eso hay `noindex`, `Disallow: /` y `X-Robots-Tag: noindex` en el host `app.mentalcareclinic.com` y en `*.vercel.app`.
