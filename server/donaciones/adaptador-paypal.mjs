import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  MONEDA,
  PREFIJO_RUBRO,
  RECEPTOR_SIMULADO,
  comisionDemo,
  modoPayPal,
  montoValido,
  netoDemo,
  referenciaValida,
} from "./contrato.mjs";
import { secretoEstado } from "./estado.mjs";

export function hexAleatorio(bytes = 4) {
  return randomBytes(bytes).toString("hex").toUpperCase();
}

export function crearReferenciaOpaca(rubro) {
  const prefijo = PREFIJO_RUBRO[rubro];
  if (!prefijo) throw new Error("rubro_invalido");
  return `MCC-FOND-${prefijo}-${hexAleatorio(4)}`;
}

export function crearOrdenIdSimulado() {
  return `SIM-ORD-${hexAleatorio(4)}`;
}

export function payloadCrearOrden(entrada) {
  if (!referenciaValida(entrada.referenciaOpaca)) {
    throw new Error("referencia_invalida");
  }
  if (!montoValido(entrada.montoMxn)) {
    throw new Error("monto_invalido");
  }
  return {
    intent: "CAPTURE",
    purchase_units: [
      {
        custom_id: entrada.referenciaOpaca,
        invoice_id: entrada.referenciaOpaca,
        amount: {
          currency_code: MONEDA,
          value: entrada.montoMxn.toFixed(2),
        },
      },
    ],
  };
}

function resultadoBase(orden, extra = {}) {
  return {
    ordenId: orden.ordenId,
    estado: extra.estado ?? orden.estado,
    referenciaOpaca: orden.referenciaOpaca,
    moneda: extra.moneda ?? MONEDA,
    montoBruto: extra.montoBruto ?? orden.montoBruto,
    comision: extra.comision ?? orden.comision,
    montoNeto: extra.montoNeto ?? orden.montoNeto,
    receptorId: extra.receptorId ?? orden.receptorId,
    urlAprobacion: extra.urlAprobacion,
  };
}

function ordenDesdeEntrada(ordenId, entrada, estado = "CREATED") {
  return {
    ordenId,
    estado,
    referenciaOpaca: entrada.referenciaOpaca,
    montoBruto: entrada.montoMxn,
    comision: comisionDemo(entrada.montoMxn),
    montoNeto: netoDemo(entrada.montoMxn),
    receptorId: RECEPTOR_SIMULADO,
  };
}

function redondeoDistinto(monto) {
  return Math.round((monto + 1) * 100) / 100;
}

function crearAdaptadorSimulado() {
  return {
    modo: "simulado",
    async crearOrden(entrada) {
      payloadCrearOrden(entrada);
      const ordenId = crearOrdenIdSimulado();
      return resultadoBase(ordenDesdeEntrada(ordenId, entrada, "CREATED"));
    },
    async capturarOrden(ordenId, opciones = {}) {
      const entrada = {
        referenciaOpaca: opciones.referenciaOpaca,
        montoMxn: opciones.montoMxn,
      };
      if (!referenciaValida(entrada.referenciaOpaca) || !montoValido(entrada.montoMxn)) return null;
      const orden = ordenDesdeEntrada(ordenId, entrada, "CREATED");
      const escenario = opciones.escenario ?? "exito";
      if (escenario === "cancelar") return resultadoBase(orden, { estado: "VOIDED" });
      if (escenario === "rechazar") return resultadoBase(orden, { estado: "DECLINED" });
      if (escenario === "en_revision") return resultadoBase(orden, { estado: "PENDING" });
      if (escenario === "monto_incorrecto") {
        return resultadoBase(orden, { estado: "COMPLETED", montoBruto: redondeoDistinto(orden.montoBruto) });
      }
      if (escenario === "receptor_incorrecto") {
        return resultadoBase(orden, { estado: "COMPLETED", receptorId: "SIM-RECEPTOR-AJENO" });
      }
      if (escenario === "moneda_incorrecta") {
        return resultadoBase(orden, { estado: "COMPLETED", moneda: "USD" });
      }
      return resultadoBase(orden, { estado: "COMPLETED" });
    },
    async consultarOrden(ordenId, opciones = {}) {
      if (!ordenId) return null;
      if (!opciones.referenciaOpaca) return null;
      return resultadoBase(
        ordenDesdeEntrada(
          ordenId,
          { referenciaOpaca: opciones.referenciaOpaca, montoMxn: opciones.montoMxn },
          opciones.estadoPayPal ?? "CREATED",
        ),
      );
    },
    async reembolsarCaptura(capturaId) {
      return { estado: "COMPLETED", reembolsoId: `SIM-REF-${hexAleatorio(4)}`, capturaId };
    },
    async verificarWebhook(headers, cuerpoCrudo, env = process.env) {
      const firma = headers.get("x-paypal-sim-signature") ?? "";
      const secreto = secretoEstado(env);
      if (!firma || !secreto) return { valido: false };
      const esperada = createHmac("sha256", secreto).update(cuerpoCrudo).digest("hex");
      const a = Buffer.from(firma);
      const b = Buffer.from(esperada);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return { valido: false };
      let payload;
      try {
        payload = JSON.parse(cuerpoCrudo);
      } catch {
        return { valido: false };
      }
      return {
        valido: true,
        eventoId: payload?.event_id,
        tipo: payload?.event_type,
        payload,
      };
    },
  };
}

function credencialesSandbox(env) {
  return {
    clientId: String(env.PAYPAL_SANDBOX_CLIENT_ID ?? "").trim(),
    clientSecret: String(env.PAYPAL_SANDBOX_CLIENT_SECRET ?? "").trim(),
    webhookId: String(env.PAYPAL_SANDBOX_WEBHOOK_ID ?? "").trim(),
    merchantId: String(env.PAYPAL_SANDBOX_MERCHANT_ID ?? "").trim(),
  };
}

function crearAdaptadorSandbox(env) {
  const creds = credencialesSandbox(env);
  const listo = Boolean(creds.clientId && creds.clientSecret && creds.merchantId);
  const noListo = async () => {
    const error = new Error("sandbox_no_configurado");
    error.codigo = "sandbox_no_configurado";
    throw error;
  };
  return {
    modo: "sandbox",
    listo,
    host: "https://api-m.sandbox.paypal.com",
    async crearOrden(entrada) {
      payloadCrearOrden(entrada);
      return noListo();
    },
    async capturarOrden() {
      return noListo();
    },
    async consultarOrden() {
      return noListo();
    },
    async reembolsarCaptura() {
      return noListo();
    },
    async verificarWebhook() {
      return { valido: false };
    },
  };
}

export function crearAdaptador(env = process.env) {
  const modo = modoPayPal(env);
  if (modo === "sandbox") return crearAdaptadorSandbox(env);
  if (modo === "simulado") return crearAdaptadorSimulado();
  const error = new Error("cobros_reales_bloqueados");
  error.codigo = "cobros_reales_bloqueados";
  throw error;
}

export function firmarWebhookSimulado(cuerpoCrudo, env = process.env) {
  return createHmac("sha256", secretoEstado(env)).update(cuerpoCrudo).digest("hex");
}
