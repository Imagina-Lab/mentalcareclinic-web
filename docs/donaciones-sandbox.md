# Donaciones PayPal Sandbox (servidor)

Aprobación `AP-2026-12-30-05`. Esta etapa deja el servidor de `/donaciones` en modo Sandbox. No autoriza cobros reales, llaves Live, Producción ni fusionar a `main`.

Neon Free, instalado desde el Marketplace de Vercel, es permanente y no pide tarjeta ([precios de Neon](https://neon.com/pricing)). La base la crea Pedro; este repositorio no aplica SQL contra una base real.

## Variables (solo Preview de `feat/donaciones-sandbox`)

Valores vacíos en `.env.example`. Nadie escribe secretos en el repo.

| Variable | Uso |
| --- | --- |
| `PAYPAL_MODE` | `sandbox` activa este adaptador. Vacío = `simulado`. |
| `PAYPAL_SANDBOX_CLIENT_ID` | OAuth contra `https://api-m.sandbox.paypal.com`. |
| `PAYPAL_SANDBOX_CLIENT_SECRET` | OAuth. |
| `PAYPAL_SANDBOX_WEBHOOK_ID` | Verificación de firma. Si falta, el webhook responde 503. |
| `PAYPAL_SANDBOX_MERCHANT_ID` | Receptor esperado. Si falta, el webhook responde 503. Si el evento trae otro `merchant_id`, no se confirma la donación. |
| `DONACIONES_DATABASE_URL` | Única cadena que lee el servidor. Driver `@neondatabase/serverless`. |
| `DONACIONES_SIM_SECRET` | Sigue firmando la cookie del modo `simulado`. |

`PAYPAL_LIVE_*` quedan reservados y comentados. El código no los lee.

Si `PAYPAL_MODE` y las variables Sandbox están en todo Preview, cualquier despliegue sin credenciales o sin base responde 503 con un código legible.

## Candados

503 si `VERCEL_ENV === "production"`, si el host es `mentalcareclinic.com` o cualquier `*.mentalcareclinic.com`, o si `PAYPAL_MODE` no es `simulado` ni `sandbox`. `reembolsar` responde 409 en Sandbox.

El servidor decide el rótulo `Sandbox · Sin cargos reales` y lo devuelve en `rotulo`.

## Base

Esquema: `db/donaciones/001_inicial.sql`. Rollback: `db/donaciones/001_inicial.down.sql`. El aplicador `node scripts/donaciones/migrar.mjs` lee solo `DONACIONES_DATABASE_URL` y no corre en el build.

Se guarda referencia opaca, monto, rubro, estado, `paypal_orden_id` y `paypal_captura_id`. No se guarda `payer_id`, correo, nombre, IP ni datos de salud. Conservación provisional: `RETENCION_SANDBOX_DIAS = 30`.

## Contrato de `/api/donaciones` en Sandbox

- `crear_orden` recibe `{ rubro, montoMxn, idempotencyKey }`. La idempotencia es el trinomio clave + destino + monto en centavos. La misma clave con otro monto u otro destino crea una orden nueva. El mismo trinomio repetido devuelve la misma orden.
- `capturar_orden` recibe `{ ordenId, rubro, montoMxn }`. `rubro` y `montoMxn` son obligatorios. Si no coinciden con la base, o si PayPal devuelve otro monto u otra referencia, responde `409` `orden_no_coincide` y no llama al capture.
- Frontend debe mandar `rubro` y `montoMxn` al capturar o al volver de PayPal.

## Webhook

`POST /api/donaciones-webhook` verifica `POST /v1/notifications/verify-webhook-signature` con el cuerpo crudo exacto. Firma inválida o 400/422 de PayPal: 400. Duplicado (`event.id`): 200, y el evento solo se registra cuando el proceso termina bien. Error temporal, red o timeout: 503.

La URL de Preview lleva el bypass de Vercel solo en el registro de PayPal. El código no registra la query.

## Pruebas

`npm test` cubre el modo `simulado` y, en `tests/donaciones-sandbox.test.mjs`, el Sandbox con `fetch` y base simulados. No hay llamadas reales a PayPal.
