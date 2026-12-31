-- Migración inicial de donaciones Sandbox (AP-2026-12-30-05).
-- Sin secretos. Solo identificadores internos, monto, destino y estado.
-- Aplicar con scripts/donaciones/migrar.mjs o en el editor SQL de Neon.
-- El rollback está en 001_inicial.down.sql.

create table if not exists donaciones_migraciones (
  version text primary key,
  aplicada_en timestamptz not null default now()
);

create table if not exists ordenes (
  id uuid primary key default gen_random_uuid(),
  entorno text not null check (entorno = 'sandbox'),
  referencia_opaca text not null unique
    check (referencia_opaca ~ '^MCC-FOND-(VA|TR|ER|DM)-[0-9A-F]{8}$'),
  rubro text not null check (rubro in ('valoraciones','tratamientos','estancia_residencial','donde_mas_se_necesite')),
  monto_centavos integer not null check (monto_centavos > 0),
  moneda text not null default 'MXN' check (moneda = 'MXN'),
  clave_idempotencia text not null,
  unique (clave_idempotencia, rubro, monto_centavos),
  paypal_request_id_crear text not null unique,
  paypal_request_id_capturar text unique,
  paypal_orden_id text unique,
  paypal_captura_id text unique,
  estado text not null default 'creada'
    check (estado in ('creada','aprobada','en_revision','confirmada','cancelada','rechazada','discrepancia','reembolsada')),
  contabilizada boolean not null default false,
  folio text unique,
  comision_centavos integer,
  neto_centavos integer,
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now()
);
create index if not exists ordenes_rubro_estado on ordenes (rubro, estado);
create index if not exists ordenes_creada_en on ordenes (creada_en);

create table if not exists eventos_webhook (
  event_id text primary key,
  tipo text not null,
  paypal_orden_id text,
  paypal_captura_id text,
  orden_id uuid references ordenes (id),
  resultado text not null,
  recibido_en timestamptz not null default now()
);
create index if not exists eventos_recibido_en on eventos_webhook (recibido_en);

insert into donaciones_migraciones (version)
values ('001_inicial')
on conflict (version) do nothing;
