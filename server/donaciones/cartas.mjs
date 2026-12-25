export const BLOQUEOS_CARTAS = [
  "obra_sin_licencia",
  "riesgo_identificacion",
  "sin_carta",
  "enlace_vencido",
  "permiso_revocado",
  "respuesta_bloqueada",
];

const ESCENARIOS = {
  1: new Set(["aceptar_envio", "rechazar", "silencio", "retirar", "aceptar_respuesta", "rechazar_respuesta"]),
  2: new Set(["autorizar_con_licencia", "obra_sin_licencia"]),
  3: new Set(["revision_ok", "riesgo_identificacion", "sin_carta"]),
  4: new Set(["entregar", "enlace_vencido", "permiso_revocado"]),
  5: new Set(["respuesta_ok", "respuesta_bloqueada", "cerrar", "reportar"]),
};

export function cartasIniciales() {
  return {
    paso: 0,
    apoyoIntacto: true,
    permisoEnvio: null,
    permisoRespuesta: null,
    licencia: false,
    cartaLista: false,
    entregada: false,
    enlaceVencido: false,
    respuestaHecha: false,
    bloqueo: "",
    permisoDonante: "",
    soloAgradecimiento: true,
    intercambioCerrado: false,
    reporte: false,
  };
}

export function cartasPublicas(cartas) {
  return {
    paso: cartas.paso,
    apoyoIntacto: cartas.apoyoIntacto,
    permisoEnvio: cartas.permisoEnvio,
    permisoRespuesta: cartas.permisoRespuesta,
    licencia: cartas.licencia,
    cartaLista: cartas.cartaLista,
    entregada: cartas.entregada,
    enlaceVencido: cartas.enlaceVencido,
    respuestaHecha: cartas.respuestaHecha,
    bloqueo: cartas.bloqueo || null,
    permisoDonante: cartas.permisoDonante || null,
    soloAgradecimiento: cartas.soloAgradecimiento,
    intercambioCerrado: cartas.intercambioCerrado,
    reporte: cartas.reporte,
    mensajeEnviado: cartas.entregada === true,
  };
}

function rechazo(cartas, bloqueo) {
  cartas.bloqueo = bloqueo;
  cartas.soloAgradecimiento = bloqueo !== "respuesta_bloqueada";
  if (bloqueo !== "respuesta_bloqueada") cartas.entregada = false;
  return { ok: false, codigo: bloqueo, cartas };
}

export function aplicarPermisoDonante(cartas, permiso) {
  if (permiso !== "aceptar" && permiso !== "omitir" && permiso !== "retirar") {
    return { ok: false, codigo: "solicitud_invalida", cartas };
  }
  cartas.permisoDonante = permiso;
  if (permiso === "retirar" || permiso === "omitir") {
    if (cartas.entregada) cartas.entregada = false;
    cartas.soloAgradecimiento = true;
  }
  return { ok: true, cartas };
}

export function ejecutarPasoCartas(cartas, paso, escenario) {
  if (!Number.isInteger(paso) || paso < 1 || paso > 5) {
    return { ok: false, codigo: "solicitud_invalida", cartas };
  }
  if (!ESCENARIOS[paso].has(escenario)) {
    return { ok: false, codigo: "solicitud_invalida", cartas };
  }

  cartas.apoyoIntacto = true;

  if (paso === 1) {
    cartas.bloqueo = "";
    if (escenario === "aceptar_envio") {
      cartas.permisoEnvio = true;
      cartas.soloAgradecimiento = false;
    } else if (escenario === "aceptar_respuesta") {
      cartas.permisoRespuesta = true;
    } else if (escenario === "rechazar_respuesta") {
      cartas.permisoRespuesta = false;
    } else {
      cartas.permisoEnvio = false;
      cartas.soloAgradecimiento = true;
      if (escenario === "retirar") cartas.permisoRespuesta = false;
    }
    cartas.paso = 1;
    return { ok: true, cartas };
  }

  if (paso === 2) {
    if (cartas.permisoEnvio !== true) {
      cartas.soloAgradecimiento = true;
      cartas.paso = 1;
      return { ok: true, cartas };
    }
    if (escenario === "obra_sin_licencia") {
      cartas.licencia = false;
      cartas.paso = 2;
      return rechazo(cartas, "obra_sin_licencia");
    }
    cartas.licencia = true;
    cartas.bloqueo = "";
    cartas.paso = 2;
    return { ok: true, cartas };
  }

  if (paso === 3) {
    if (cartas.licencia !== true) return rechazo(cartas, "obra_sin_licencia");
    if (escenario === "sin_carta") {
      cartas.cartaLista = false;
      cartas.paso = 3;
      return rechazo(cartas, "sin_carta");
    }
    if (escenario === "riesgo_identificacion") {
      cartas.cartaLista = false;
      cartas.paso = 3;
      return rechazo(cartas, "riesgo_identificacion");
    }
    cartas.cartaLista = true;
    cartas.bloqueo = "";
    cartas.soloAgradecimiento = false;
    cartas.paso = 3;
    return { ok: true, cartas };
  }

  if (paso === 4) {
    if (cartas.cartaLista !== true) {
      return rechazo(cartas, cartas.bloqueo || "sin_carta");
    }
    if (escenario === "enlace_vencido") {
      cartas.enlaceVencido = true;
      cartas.paso = 4;
      return rechazo(cartas, "enlace_vencido");
    }
    if (escenario === "permiso_revocado" || cartas.permisoEnvio !== true || cartas.permisoDonante === "retirar") {
      cartas.paso = 4;
      return rechazo(cartas, "permiso_revocado");
    }
    if (cartas.permisoDonante !== "aceptar") {
      cartas.paso = 4;
      return rechazo(cartas, "permiso_revocado");
    }
    cartas.enlaceVencido = false;
    cartas.entregada = true;
    cartas.soloAgradecimiento = false;
    cartas.bloqueo = "";
    cartas.paso = 4;
    return { ok: true, cartas };
  }

  if (cartas.entregada !== true) {
    return rechazo(cartas, cartas.bloqueo || "enlace_vencido");
  }
  if (escenario === "respuesta_bloqueada") {
    cartas.paso = 5;
    return rechazo(cartas, "respuesta_bloqueada");
  }
  if (cartas.permisoRespuesta !== true) {
    cartas.paso = 5;
    return rechazo(cartas, "respuesta_bloqueada");
  }
  if (escenario === "cerrar") {
    cartas.intercambioCerrado = true;
    cartas.paso = 5;
    cartas.bloqueo = "";
    return { ok: true, cartas };
  }
  if (escenario === "reportar") {
    cartas.reporte = true;
    cartas.paso = 5;
    cartas.bloqueo = "";
    return { ok: true, cartas };
  }
  if (cartas.intercambioCerrado) {
    return { ok: false, codigo: "solicitud_invalida", cartas };
  }
  cartas.respuestaHecha = true;
  cartas.paso = 5;
  cartas.bloqueo = "";
  return { ok: true, cartas };
}
