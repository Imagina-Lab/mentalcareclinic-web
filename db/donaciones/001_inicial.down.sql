-- Rollback de 001_inicial. Quita el esquema de donaciones Sandbox.
-- No toca otras bases. Ejecutar solo en el proyecto Neon de donaciones.

drop table if exists eventos_webhook;
drop table if exists ordenes;
delete from donaciones_migraciones where version = '001_inicial';
drop table if exists donaciones_migraciones;
