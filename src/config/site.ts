import { pideIndexar, urlDelSitio, URL_INDEXABLE } from "../../scripts/sitio-url.mjs";

/**
 * Datos de la clínica. Los textos de cada página están en src/content/.
 * `pendientes` guarda datos sin confirmar. No se interpolan en el HTML ni en el JSON-LD.
 *
 * La medición de visitas solo sale de PUBLIC_GA4_ID en el build. Si no viene,
 * no hay aviso ni script de analítica. No hay píxel de Meta.
 */

export const pendientes = {
  horario: "[HORARIO POR CONFIRMAR]",
  cofepris: "[POR CONFIRMAR: número de aviso o permiso COFEPRIS]",
  precioDesde: "[POR CONFIRMAR: precio desde]",
  equipo: "[POR CONFIRMAR: nombre, fotografía y cédula profesional del equipo]",
  recorrido: "[POR CONFIRMAR: recorrido y fotos de las instalaciones]",
  razonSocial: "[POR CONFIRMAR: razón social o nombre de la persona física titular]",
  rfc: "[POR CONFIRMAR: RFC]",
  domicilioFiscal: "[POR CONFIRMAR: domicilio fiscal]",
  correoPrivacidad: "info@mentalcareclinic.com",
  telefonoPrivacidad: "961 100 3707",
  responsableDatos: "Director General de la A.C.",
  curp: "[POR CONFIRMAR: si se pide CURP]",
  otrosSensibles:
    "[POR CONFIRMAR: otros datos sensibles que se recaben, por ejemplo creencias religiosas o vida sexual]",
  videovigilancia: "[POR CONFIRMAR: si hay videovigilancia]",
  aseguradoras: "[POR CONFIRMAR: transferencias a aseguradoras, solo si aplica]",
  terceros: "[POR CONFIRMAR: terceros y finalidad de otras transferencias]",
  encargados: "[POR CONFIRMAR: sistema de expediente y otros encargados]",
  horarioArco: "de lunes a viernes, de 10:00 a 14:00",
  fechaAviso: "[POR CONFIRMAR: fecha de publicación del aviso revisado por un abogado]",
  plazoExpediente: "[POR CONFIRMAR CON ABOGADO: plazo de conservación del expediente clínico]",
  nom004: "[POR CONFIRMAR CON ABOGADO: NOM-004-SSA3-2012]",
  profeco: "[POR CONFIRMAR: vigencia del Registro Público para Evitar Publicidad de PROFECO]",
  menores: "[POR CONFIRMAR CON ABOGADO: reglas para menores y personas que no pueden consentir]",
  tiktok: "[POR CONFIRMAR: cuenta de TikTok, si existe]",
  coordenadas: "[POR CONFIRMAR: coordenadas para el mapa]",
  casaDeMedioCamino:
    "[POR CONFIRMAR: si la residencia debe presentarse también como casa de medio camino]",
  avisoSimplificado: "[POR CONFIRMAR CON ABOGADO: texto del aviso de privacidad simplificado]",
} as const;

export type Unidad = "consulta" | "residencial";
export type AlcancePagina = Unidad | "ambas";

type CanalUnidad = {
  unidad: Unidad;
  nombre: string;
  para: string;
  whatsapp: { display: string; waNumero: string };
  llamada: { display: string; href: string };
};

export const unidades = {
  consulta: {
    unidad: "consulta",
    nombre: "MentalCareClinic - Consulta Externa",
    para: "citas y especialidades",
    whatsapp: { display: "961 369 2795", waNumero: "529613692795" },
    llamada: { display: "961 369 2795", href: "tel:+529613692795" },
  },
  residencial: {
    unidad: "residencial",
    nombre: "MentalCareClinic - Estancia Residencial",
    para: "orientación de la Estancia Residencial",
    whatsapp: { display: "961 100 3707", waNumero: "529611003707" },
    llamada: { display: "961 100 3707", href: "tel:+529611003707" },
  },
} as const satisfies Record<Unidad, CanalUnidad>;

/** Domicilios literales. El CP 29034 sí se publica. El 29010 es solo el del aviso. */
export const domicilios = {
  consulta: "Av. 15 Norte Oriente 539, interior A, col. La Pimienta, CP 29034, Tuxtla Gutiérrez",
  residencial:
    "Av. 15 Norte Oriente 539, interiores 2, 3, 4 y 5, col. La Pimienta, CP 29034, Tuxtla Gutiérrez",
} as const;

export const codigoPostal = "29034";

export const site = {
  nombre: "MentalCareClinic",
  url: urlDelSitio(),
  locale: "es-MX",
  idioma: "es-MX",
  email: "info@mentalcareclinic.com",
  emailHref: "mailto:info@mentalcareclinic.com",
  descripcionCorta:
    "Clínica de salud mental en Tuxtla Gutiérrez, Chiapas. Consulta externa y estancia residencial.",
  posicionamiento:
    "Una residencia abierta y voluntaria de salud mental en Tuxtla Gutiérrez: el paso entre el hospital y la casa.",
  direccion: {
    ciudad: "Tuxtla Gutiérrez",
    estado: "Chiapas",
    pais: "México",
    paisCodigo: "MX",
    codigoPostal,
  },
  visitasErpa:
    "Las visitas se organizan en el horario que autoriza la clínica y pueden ajustarse según la evolución, el reglamento vigente y el criterio de la clínica.",
  redes: [
    {
      nombre: "Facebook",
      href: "https://www.facebook.com/mentalcareclinic",
    },
    {
      nombre: "Instagram",
      href: "https://www.instagram.com/mentalcare_clinic",
    },
  ],
  ogImage: "/og.jpg",
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt:
    "Ilustración de una casa blanca de dos pisos con la puerta abierta y el logotipo de MentalCareClinic, en tonos azules",
} as const;

/** Textos visibles mientras faltan datos que no deben publicarse. */
export const copiaPublica = {
  equipo:
    "Nuestro equipo de psiquiatría, psicología, enfermería y acompañamiento le atiende de forma coordinada.",
  fotos:
    "Estas son algunas áreas de la casa. Puede conocerlas en persona en la cita de información de la Estancia Residencial.",
} as const;

export const navegacion = [
  { href: "/", label: "Inicio" },
  { href: "/residencia-puertas-abiertas", label: "Residencia" },
  { href: "/estabilizacion", label: "Estabilización" },
  { href: "/consulta-externa", label: "Consulta" },
  { href: "/historia", label: "Historia" },
  { href: "/contacto", label: "Contacto" },
] as const;

export const rutasPublicas = [
  "/",
  "/residencia-puertas-abiertas",
  "/estabilizacion",
  "/consulta-externa",
  "/historia",
  "/contacto",
] as const;

const GA4_RE = /^G-[A-Z0-9]+$/i;

function leerGa4(): string {
  const desdeProceso = process.env.PUBLIC_GA4_ID;
  if (typeof desdeProceso === "string" && desdeProceso.trim()) return desdeProceso.trim();
  return (import.meta.env.PUBLIC_GA4_ID ?? "").trim();
}

function idGa4(valor: string): string {
  const limpio = valor.trim();
  if (!limpio) return "";
  if (!GA4_RE.test(limpio)) {
    console.warn("[analítica] Se ignoró PUBLIC_GA4_ID porque no tiene el formato esperado.");
    return "";
  }
  return limpio;
}

export const analitica = {
  ga4: idGa4(leerGa4()),
};

export function hayAnalitica(): boolean {
  return Boolean(analitica.ga4);
}

/**
 * Indexar solo en producción, con PUBLIC_INDEXAR=1 y la URL de www.
 * Vacío o 0 dejan noindex. El host app y *.vercel.app siguen con X-Robots-Tag.
 */
export function seIndexa(): boolean {
  return process.env.VERCEL_ENV === "production" && pideIndexar() && site.url === URL_INDEXABLE;
}

export function canalDe(unidad: Unidad) {
  return unidades[unidad];
}

export function whatsappHref(unidad: Unidad, mensaje: string): string {
  return `https://wa.me/${canalDe(unidad).whatsapp.waNumero}?text=${encodeURIComponent(mensaje)}`;
}

/** El nombre accesible repite el texto visible y el número del href. */
export function rotuloLlamada(display: string) {
  return `Llame al ${display}`;
}

export function rotuloWhatsapp(display: string) {
  return `WhatsApp a MentalCareClinic al ${display} (se abre en otra pestaña)`;
}

export function rotuloAgendar(display: string) {
  return `Agendar en Consulta Externa: ${display} (se abre en otra pestaña)`;
}

export function rotuloWhatsappUnidad(unidad: string, display: string) {
  return `${unidad} WhatsApp al ${display} (se abre en otra pestaña)`;
}

/** En una página de las dos unidades, la estancia es la principal. */
export function unidadPrincipal(alcance: AlcancePagina): Unidad {
  if (alcance === "ambas") return "residencial";
  return alcance;
}

export function unidadesDe(alcance: AlcancePagina): Unidad[] {
  if (alcance === "ambas") return ["consulta", "residencial"];
  return [alcance];
}

export function alcanceDeRuta(path: string): AlcancePagina {
  const limpia = path.split("?")[0].replace(/\/+$/, "") || "/";
  const ambas = new Set([
    "/",
    "/historia",
    "/contacto",
    "/para-profesionales",
    "/preguntas-frecuentes",
    "/404",
  ]);
  const residencial = new Set([
    "/residencia-puertas-abiertas",
    "/erpa",
    "/estabilizacion",
    "/erep",
    "/medio-camino",
    "/para-familias",
  ]);
  if (limpia === "/consulta-externa") return "consulta";
  if (residencial.has(limpia)) return "residencial";
  if (ambas.has(limpia)) return "ambas";
  throw new Error(`No hay alcance para la ruta ${limpia}`);
}

export function canonical(path: string): string {
  if (path === "/") return `${site.url}/`;
  return `${site.url}${path}`;
}

/** Pin del 539, entre 4a y 5a Oriente. */
export const mapaPin = {
  lat: 16.76675,
  lng: -93.1091,
  src: "https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s16.76675,-93.10910!6i18!3m1!1ses!5m1!1ses",
} as const;

export function mapaExternoHref(domicilio: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(domicilio)}`;
}

export function datosEstructurados(
  pagina: { path: string; titulo: string; descripcion: string },
  alcance: AlcancePagina,
) {
  const clinicaId = `${site.url}/#clinica`;
  const sitioId = `${site.url}/#sitio`;
  const visibles = unidadesDe(alcance);
  const principal = unidadPrincipal(alcance);
  const postal = (id: Unidad) => ({
    "@type": "PostalAddress",
    streetAddress: domicilios[id],
    postalCode: site.direccion.codigoPostal,
    addressLocality: site.direccion.ciudad,
    addressRegion: site.direccion.estado,
    addressCountry: site.direccion.paisCodigo,
  });
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalClinic",
        "@id": clinicaId,
        name: site.nombre,
        url: `${site.url}/`,
        logo: `${site.url}/favicon.svg`,
        image: `${site.url}${site.ogImage}`,
        description: site.descripcionCorta,
        foundingDate: "2014",
        telephone: `+${unidades.residencial.whatsapp.waNumero}`,
        email: site.email,
        medicalSpecialty: "Psychiatric",
        address: postal(principal),
        location: (["consulta", "residencial"] as const).map((id) => ({
          "@type": "Place",
          name: unidades[id].nombre,
          address: postal(id),
        })),
        areaServed: [
          { "@type": "City", name: site.direccion.ciudad },
          { "@type": "State", name: site.direccion.estado },
        ],
        sameAs: site.redes.map((red) => red.href),
        contactPoint: visibles.map((id) => ({
          "@type": "ContactPoint",
          name: unidades[id].nombre,
          telephone: `+${unidades.residencial.whatsapp.waNumero}`,
          url: `https://wa.me/${unidades.residencial.whatsapp.waNumero}`,
          contactType: "customer service",
          availableLanguage: "es",
          areaServed: "MX",
        })),
        availableService: [
          {
            "@type": "MedicalTherapy",
            name: "Estancia Residencial Breve para Valoración Global",
            url: canonical("/residencia-puertas-abiertas#valoracion-global"),
          },
          {
            "@type": "MedicalTherapy",
            name: "Estancia Residencial de Estabilización Psiquiátrica (EREP)",
            url: canonical("/estabilizacion"),
          },
          {
            "@type": "MedicalTherapy",
            name: "Estancia Residencial de Puertas Abiertas (ERPA)",
            url: canonical("/residencia-puertas-abiertas#erpa"),
          },
          {
            "@type": "MedicalTherapy",
            name: "Medio Camino",
            url: canonical("/residencia-puertas-abiertas#medio-camino"),
          },
          {
            "@type": "MedicalTherapy",
            name: "Consulta externa: psiquiatría, psicología clínica y psicoterapia",
            url: canonical("/consulta-externa"),
          },
        ],
      },
      {
        "@type": "WebSite",
        "@id": sitioId,
        url: site.url,
        name: site.nombre,
        inLanguage: "es-MX",
        publisher: { "@id": clinicaId },
      },
      {
        "@type": "WebPage",
        "@id": `${canonical(pagina.path)}#pagina`,
        url: canonical(pagina.path),
        name: pagina.titulo,
        description: pagina.descripcion,
        inLanguage: "es-MX",
        isPartOf: { "@id": sitioId },
        about: { "@id": clinicaId },
      },
    ],
  };
}
