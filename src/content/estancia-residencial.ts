/** Textos de /estancia-residencial. Backend puede importar este módulo. */

export const estanciaResidencial = {
  title: "Estancia Residencial en Tuxtla Gutiérrez | MentalCareClinic",
  description:
    "Estancia Residencial de MentalCareClinic en Tuxtla Gutiérrez: Valoración Global, EREP, ERPA y Medio Camino. Agende su cita de información sin costo.",
  h1: "Estancia Residencial",
  whatsappMessage:
    "Hola. Quiero información sobre la Estancia Residencial de MentalCareClinic en Tuxtla Gutiérrez.",
  intro:
    "La Estancia Residencial es un área de MentalCareClinic en Tuxtla Gutiérrez, independiente de Consulta Externa. Aquí encuentra las modalidades de estancia y el plazo de cada una.",
  fotos: {
    patio:
      "Patio de la casa con mesa y sillas bajo una sombrilla, y fachada blanca de dos niveles con marcos rojos",
    dormitorio:
      "Habitación con cama individual, ventana amplia con luz natural, planta y puerta de baño",
  },
  servicios: [
    {
      id: "valoracion-global",
      nombre: "Estancia para Valoración Global",
      plazo: "2 a 5 días",
      descripcion:
        "Estancia breve para valorar, con el equipo, qué modalidad de cuidado corresponde. El ingreso se acuerda después de esa revisión.",
    },
    {
      id: "erep",
      nombre: "Estancia Breve para Estabilización (EREP)",
      plazo: "15 días a 3 meses según evolución",
      descripcion:
        "Periodo breve de mayor acompañamiento, observación y organización de la rutina, para preparar la continuidad del cuidado. No es un hospital.",
    },
    {
      id: "erpa",
      nombre: "Estancia Residencial de Puertas Abiertas (ERPA)",
      plazo: "al menos 6 meses",
      descripcion:
        "Residencia abierta y voluntaria para sostener la vida cotidiana, el tratamiento y la convivencia, con la familia todavía presente.",
    },
    {
      id: "medio-camino",
      nombre: "Medio Camino",
      plazo: "estancia sin pernocta con turno matutino y vespertino",
      descripcion:
        "Acompañamiento en horarios fijos, sin pernocta, para sostener actividades y rutina durante el día.",
    },
  ],
  cierre: {
    titulo: "Cita de información sin costo",
    texto:
      "La cita de información de las Estancias Residenciales no tiene costo. Puede ser presencial o en línea, y se agenda por WhatsApp al 961 100 3707.",
    direccion:
      "Av. 15 Norte Oriente núm. 539, interiores 2, 3, 4 y 5, col. La Pimienta, Tuxtla Gutiérrez.",
  },
} as const;
