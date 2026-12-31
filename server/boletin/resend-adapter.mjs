const TEAM_ESPERADO = "MentalCareClinic";

function texto(valor) {
  return String(valor ?? "").trim();
}

export class ResendBoletinAdapter {
  constructor(env = process.env) {
    this.env = env;
    this.bloqueado = true;
  }

  configuracion() {
    return {
      teamId: texto(this.env.RESEND_TEAM_ID),
      teamNombre: texto(this.env.RESEND_TEAM_NAME),
      segmentId: texto(this.env.RESEND_SEGMENT_ID),
      topicId: texto(this.env.RESEND_TOPIC_ID),
      from: texto(this.env.RESEND_FROM),
      apiKey: texto(this.env.RESEND_API_KEY),
      rastreoAperturas: false,
      rastreoClics: false,
    };
  }

  validarFrontera() {
    const cfg = this.configuracion();
    if (cfg.teamNombre && cfg.teamNombre !== TEAM_ESPERADO) {
      return { ok: false, motivo: "team" };
    }
    if (!cfg.teamId || !cfg.segmentId || !cfg.topicId || !cfg.from || !cfg.apiKey) {
      return { ok: false, motivo: "configuracion" };
    }
    if (cfg.rastreoAperturas || cfg.rastreoClics) {
      return { ok: false, motivo: "rastreo" };
    }
    return { ok: true, cfg };
  }

  #bloqueado() {
    return {
      ok: false,
      bloqueado: true,
      motivo: "Esta rama no envía correo ni llama a Resend.",
    };
  }

  async contactoPendiente() {
    this.validarFrontera();
    return this.#bloqueado();
  }

  async correoConfirmacion() {
    this.validarFrontera();
    return this.#bloqueado();
  }

  async confirmar() {
    this.validarFrontera();
    return this.#bloqueado();
  }

  async baja() {
    this.validarFrontera();
    return this.#bloqueado();
  }

  async broadcastBorrador() {
    this.validarFrontera();
    return this.#bloqueado();
  }
}
