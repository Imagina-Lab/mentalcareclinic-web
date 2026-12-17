import sharp from "sharp";

/**
 * public/og.jpg sale de la ilustración 2400×1260.
 * La franja x 285–915 no es Grafito ni un fondo plano: mezcla cielo, casa y camino.
 * El logo claro (#046495) va sobre el área clara del camino (x 460, y 492, 280×81
 * en el lienzo de 1200×630). Contraste mínimo medido 5.72:1.
 */
const FUENTE = "src/assets/og/og-compartir-2400x1260.png";
const LOGO = "public/logo/mcc-logo-horizontal-claro.svg";
const ANCHO = 280;
const ALTO = Math.round((ANCHO * 597.2) / 2070.7);
const X = 460;
const Y = 492;

const logo = await sharp(LOGO)
  .resize(ANCHO * 2, ALTO * 2, { fit: "fill" })
  .png()
  .toBuffer();
const base = await sharp(FUENTE).png().toBuffer();
// Se compone a 2400 y después se reduce: en un solo pipeline sharp recorta el logo.
const compuesto = await sharp(base)
  .composite([{ input: logo, left: X * 2, top: Y * 2 }])
  .png()
  .toBuffer();

await sharp(compuesto)
  .resize(1200, 630)
  .jpeg({ quality: 90, chromaSubsampling: "4:4:4", mozjpeg: true })
  .toFile("public/og.jpg");
