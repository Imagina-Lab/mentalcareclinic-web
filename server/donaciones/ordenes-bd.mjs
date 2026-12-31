import { randomUUID } from "node:crypto";
import {
  MONEDA,
  RETENCION_SANDBOX_DIAS,
  RUBROS,
  RUBROS_INICIALES,
  comisionDemo,
  netoDemo,
} from "./contrato.mjs";

function filas(resultado) {
  if (!resultado) return [];
  if (Array.isArray(resultado)) return resultado;
  if (Array.isArray(resultado.rows)) return resultado.rows;
  return [];
}

function errorBd(causa) {
  const error = new Error("base_no_disponible");
  error.codigo = "base_no_disponible";
  error.cause = causa;
  return error;
}

function esUnico(error) {
  const codigo = String(error?.codigo ?? error?.code ?? "");
  const texto = String(error?.message ?? "");
  return codigo === "23505" || /unique|duplicate/i.test(texto);
}

async function consultar(bd, texto, params = []) {
  try {
    return filas(await bd.query(texto, params));
  } catch (error) {
    if (esUnico(error)) throw error;
    throw errorBd(error);
  }
}

export function filaAOperacion(fila) {
  if (!fila) return null;
  const monto = Number(fila.monto_centavos) / 100;
  return {
    id: fila.paypal_orden_id || fila.id,
    uuid: fila.id,
    folio: fila.folio,
    ref: fila.referencia_opaca,
    rubro: fila.rubro,
    monto,
    comision: fila.comision_centavos == null ? comisionDemo(monto) : Number(fila.comision_centavos) / 100,
    neto: fila.neto_centavos == null ? netoDemo(monto) : Number(fila.neto_centavos) / 100,
    estado: fila.estado,
    contabilizada: Boolean(fila.contabilizada),
    creadaEn: fila.creada_en instanceof Date ? fila.creada_en.toISOString() : String(fila.creada_en),
    paypalOrdenId: fila.paypal_orden_id,
    paypalCapturaId: fila.paypal_captura_id,
    claveIdempotencia: fila.clave_idempotencia,
    paypalRequestIdCrear: fila.paypal_request_id_crear,
    paypalRequestIdCapturar: fila.paypal_request_id_capturar,
  };
}

export async function purgarSandbox(bd, dias = RETENCION_SANDBOX_DIAS) {
  await consultar(
    bd,
    `delete from eventos_webhook
      where recibido_en < now() - make_interval(days => $1)
         or orden_id in (select id from ordenes where creada_en < now() - make_interval(days => $1))`,
    [dias],
  );
  await consultar(bd, `delete from ordenes where creada_en < now() - make_interval(days => $1)`, [dias]);
}

export async function buscarPorIdempotencia(bd, clave, rubro, montoCentavos) {
  const rows = await consultar(
    bd,
    `select * from ordenes where clave_idempotencia = $1 and rubro = $2 and monto_centavos = $3`,
    [clave, rubro, montoCentavos],
  );
  return rows[0] ?? null;
}

export async function buscarPorPaypalOrden(bd, paypalOrdenId) {
  const rows = await consultar(bd, `select * from ordenes where paypal_orden_id = $1`, [paypalOrdenId]);
  return rows[0] ?? null;
}

export async function buscarPorReferencia(bd, referencia) {
  const rows = await consultar(bd, `select * from ordenes where referencia_opaca = $1`, [referencia]);
  return rows[0] ?? null;
}

export async function buscarPorCaptura(bd, capturaId) {
  const rows = await consultar(bd, `select * from ordenes where paypal_captura_id = $1`, [capturaId]);
  return rows[0] ?? null;
}

export async function buscarPorUuid(bd, id) {
  const rows = await consultar(bd, `select * from ordenes where id = $1`, [id]);
  return rows[0] ?? null;
}

export async function insertarOrden(bd, datos) {
  const id = datos.id ?? randomUUID();
  try {
    const rows = await consultar(
      bd,
      `insert into ordenes (
         id, entorno, referencia_opaca, rubro, monto_centavos, moneda,
         clave_idempotencia, paypal_request_id_crear, estado
       ) values ($1, 'sandbox', $2, $3, $4, $5, $6, $7, 'creada')
       returning *`,
      [
        id,
        datos.referenciaOpaca,
        datos.rubro,
        datos.montoCentavos,
        MONEDA,
        datos.claveIdempotencia,
        datos.paypalRequestIdCrear,
      ],
    );
    return { fila: rows[0], duplicada: false };
  } catch (error) {
    if (!esUnico(error)) throw error.codigo === "base_no_disponible" ? error : errorBd(error);
    const existente =
      (await buscarPorIdempotencia(bd, datos.claveIdempotencia, datos.rubro, datos.montoCentavos)) ||
      (await buscarPorReferencia(bd, datos.referenciaOpaca));
    return { fila: existente, duplicada: true };
  }
}

export async function guardarPaypalOrden(bd, id, paypalOrdenId, requestIdCapturar) {
  const rows = await consultar(
    bd,
    `update ordenes
        set paypal_orden_id = $2,
            paypal_request_id_capturar = coalesce(paypal_request_id_capturar, $3),
            actualizada_en = now()
      where id = $1
      returning *`,
    [id, paypalOrdenId, requestIdCapturar],
  );
  return rows[0] ?? null;
}

export async function transicionar(bd, id, esperados, nuevoEstado, extra = {}) {
  const rows = await consultar(
    bd,
    `update ordenes
        set estado = $3,
            paypal_captura_id = coalesce($4, paypal_captura_id),
            comision_centavos = coalesce($5, comision_centavos),
            neto_centavos = coalesce($6, neto_centavos),
            actualizada_en = now()
      where id = $1
        and estado = any($2::text[])
      returning *`,
    [
      id,
      esperados,
      nuevoEstado,
      extra.capturaId ?? null,
      extra.comisionCentavos ?? null,
      extra.netoCentavos ?? null,
    ],
  );
  return rows[0] ?? null;
}

export async function confirmarOrden(bd, id, folio, extra = {}) {
  const rows = await consultar(
    bd,
    `update ordenes
        set estado = 'confirmada',
            contabilizada = true,
            folio = $2,
            paypal_captura_id = coalesce($3, paypal_captura_id),
            comision_centavos = coalesce($4, comision_centavos),
            neto_centavos = coalesce($5, neto_centavos),
            actualizada_en = now()
      where id = $1
        and contabilizada = false
        and estado in ('creada', 'aprobada', 'en_revision')
      returning *`,
    [id, folio, extra.capturaId ?? null, extra.comisionCentavos ?? null, extra.netoCentavos ?? null],
  );
  if (rows[0]) return { fila: rows[0], contabilizo: true };
  const actual = await buscarPorUuid(bd, id);
  return { fila: actual, contabilizo: false };
}

export async function reembolsarOrden(bd, id) {
  const rows = await consultar(
    bd,
    `update ordenes
        set estado = 'reembolsada',
            actualizada_en = now()
      where id = $1
        and estado = 'confirmada'
      returning *`,
    [id],
  );
  if (rows[0]) return { fila: rows[0], resto: true };
  const actual = await buscarPorUuid(bd, id);
  return { fila: actual, resto: false };
}

export async function buscarEvento(bd, eventId) {
  const rows = await consultar(bd, `select event_id from eventos_webhook where event_id = $1`, [eventId]);
  return rows[0] ?? null;
}

export async function registrarEvento(bd, evento) {
  try {
    const rows = await consultar(
      bd,
      `insert into eventos_webhook (event_id, tipo, paypal_orden_id, paypal_captura_id, orden_id, resultado)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (event_id) do nothing
       returning event_id`,
      [
        evento.eventId,
        evento.tipo,
        evento.paypalOrdenId ?? null,
        evento.paypalCapturaId ?? null,
        evento.ordenUuid ?? null,
        evento.resultado,
      ],
    );
    return { duplicado: rows.length === 0 };
  } catch (error) {
    if (esUnico(error)) return { duplicado: true };
    throw error;
  }
}

export async function listarOrdenes(bd) {
  return consultar(bd, `select * from ordenes order by creada_en asc`);
}

export function rubrosDesdeOrdenes(filasOrdenes) {
  const rubros = structuredClone(RUBROS_INICIALES);
  for (const fila of filasOrdenes) {
    if (!RUBROS.includes(fila.rubro)) continue;
    const monto = Number(fila.monto_centavos) / 100;
    if (fila.contabilizada && fila.estado === "confirmada") {
      rubros[fila.rubro].saldo = Math.round((rubros[fila.rubro].saldo + monto) * 100) / 100;
    }
    if (rubros[fila.rubro].saldo >= rubros[fila.rubro].meta) rubros[fila.rubro].cubierto = true;
  }
  return rubros;
}

export async function rubrosActuales(bd) {
  return rubrosDesdeOrdenes(await listarOrdenes(bd));
}
