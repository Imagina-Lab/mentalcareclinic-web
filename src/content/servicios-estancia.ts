/** Catálogo de la Estancia Residencial. Cada elemento se publica; no hay casillas vacías. */

export const serviciosEstancia = [
  {
    id: "valoracion-global",
    nombre: "Estancia Residencial Breve para Valoración Global",
    detalle:
      "Valoración médica, psiquiátrica y psicológica, de 2 a 3 días según dure la valoración.",
  },
  {
    id: "erep",
    nombre: "Estancia Residencial de Estabilización Psiquiátrica (EREP)",
    detalle: "De 15 días a 1 mes según evolución.",
  },
  {
    id: "erpa",
    nombre: "Estancia Residencial de Puertas Abiertas (ERPA)",
    detalle: "De 6 meses mínimo.",
  },
  {
    id: "medio-camino",
    nombre: "Medio Camino",
    detalle:
      "Asistencia en horarios fijos (matutino, vespertino o ambos) a las actividades del cronograma de la clínica, sin pernocta.",
  },
] as const;

export const cierreServiciosEstancia =
  "Para más información de cualquiera de ellos, agende una cita presencial o en línea por WhatsApp al 961 100 3707.";
