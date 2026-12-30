export type FuenteBoletin = {
  texto: string;
  url: string;
};

export type ArticuloBoletin = {
  id: string;
  etiqueta: string;
  titular: string;
  parrafos: string[];
  tabla?: {
    titulo: string;
    columnas: string[];
    filas: string[][];
  };
  clave?: string;
  fuentes: FuenteBoletin[];
};

export type ArticuloEspecialBoletin = {
  id: string;
  etiqueta: string;
  titular: string;
  rotulo: string;
  cita_escena: string;
  parrafos: string[];
  fuentes: FuenteBoletin[];
  autoria: string;
  declaracion_intereses: string;
};

export type SeccionBoletin = {
  id: string;
  indice: string;
  titulo: string;
  articulos: ArticuloBoletin[];
  articulo_especial?: ArticuloEspecialBoletin;
};

export type EdicionBoletin = {
  esquema: "mcc-boletin-edicion/v1";
  metadatos: {
    atribucion: string;
    slug: string;
    fecha_corte_texto: string;
    titulo: string;
    subtitulo: string;
    descripcion: string;
  };
  correo: {
    pie: {
      motivo_recepcion: string;
      baja: { texto: string };
      aviso_privacidad: { texto: string };
      baja_por_correo: { texto: string };
      responsable_domicilio: string;
    };
  };
  portada: {
    sumario: {
      numero: string;
      seccion: string;
      titular: string;
      resumen: string;
      ancla: string;
    }[];
  };
  secciones: SeccionBoletin[];
  publicidad_institucional: {
    id: string;
    rotulo: string;
    titulo_web: string;
    entrada_web_pdf: string;
    estancias: { id: string; nombre: string; texto: string }[];
    contacto_estancias: {
      boton_web: string;
      whatsapp: string;
      telefono: string;
    };
    aviso_servicios: string;
    consulta_externa: {
      nombre: string;
      especialidades_boletin: string;
      boton_web: string;
      whatsapp: string;
      telefono: string;
    };
  };
  pie_institucional: {
    nombre: string;
    domicilio: string;
    nota_web: string;
  };
  assets: {
    logo: { alt: string };
  };
};
