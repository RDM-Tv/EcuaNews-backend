-- EcuaNews · Mercados (cripto, metales, acciones) y Tasas de interés (hipotecario, ahorro, plazo fijo)
-- Ejecutar UNA vez en Supabase → SQL Editor. Es idempotente: se puede repetir sin duplicar datos.

-- 1) Columnas nuevas para los mercados en la tabla indicadores
alter table public.indicadores add column if not exists categoria text;
alter table public.indicadores add column if not exists variacion numeric;

-- 2) Tabla de tasas de interés por entidad
create table if not exists public.tasas_financieras (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('hipotecario','ahorro','plazo_fijo')),
  categoria_entidad text not null default 'banco' check (categoria_entidad in ('sistema','banco','cooperativa','publico')),
  entidad text not null,
  producto text not null,
  plazo text not null default '',
  tasa numeric(6,3) not null,
  tasa_max numeric(6,3),
  tipo_tasa text not null default 'efectiva' check (tipo_tasa in ('efectiva','nominal')),
  condicion text,
  fuente text,
  fuente_url text,
  fecha_dato date not null,
  orden integer not null default 100,
  actualizado_en timestamptz not null default now(),
  unique (tipo, entidad, producto, plazo)
);
alter table public.tasas_financieras enable row level security;
drop policy if exists "lectura_publica_tasas" on public.tasas_financieras;
create policy "lectura_publica_tasas" on public.tasas_financieras for select to anon, authenticated using (true);
-- La escritura solo la hace el backend con la clave service_role (que ignora RLS): no se crean políticas de escritura.

-- 3) Datos iniciales con fuente y fecha. Solo valores leídos de documentos oficiales de cada entidad.
--    Si ya existe la fila, NO se pisa (así no borra lo que edites en el panel).

-- ── Promedios del sistema financiero (Banco Central del Ecuador, publicados por Asobanca · septiembre 2026) ──
insert into public.tasas_financieras (tipo, categoria_entidad, entidad, producto, plazo, tasa, tasa_max, tipo_tasa, condicion, fuente, fuente_url, fecha_dato, orden) values
 ('hipotecario','sistema','Sistema financiero (BCE)','Inmobiliario (referencial / máxima)','',8.55,9.26,'efectiva','Referencial = promedio ponderado del mes; máxima = tope legal vigente','Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',10),
 ('hipotecario','sistema','Sistema financiero (BCE)','Vivienda de Interés Público (VIP)','',4.99,4.99,'efectiva','Tasa subsidiada para vivienda de interés público','Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',11),
 ('hipotecario','sistema','Sistema financiero (BCE)','Vivienda de Interés Social (VIS)','',4.99,4.99,'efectiva','Tasa subsidiada para vivienda de interés social','Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',12),
 ('ahorro','sistema','Sistema financiero (BCE)','Depósitos de ahorro (promedio)','',1.55,null,'efectiva','Promedio ponderado del sistema financiero','Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',10),
 ('plazo_fijo','sistema','Sistema financiero (BCE)','Depósitos a plazo (promedio general)','',4.99,null,'efectiva','Tasa pasiva referencial','Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',10),
 ('plazo_fijo','sistema','Sistema financiero (BCE)','Depósito a plazo','30 a 60 días',4.03,null,'efectiva',null,'Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',11),
 ('plazo_fijo','sistema','Sistema financiero (BCE)','Depósito a plazo','61 a 90 días',4.40,null,'efectiva',null,'Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',12),
 ('plazo_fijo','sistema','Sistema financiero (BCE)','Depósito a plazo','91 a 120 días',4.41,null,'efectiva',null,'Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',13),
 ('plazo_fijo','sistema','Sistema financiero (BCE)','Depósito a plazo','121 a 180 días',4.46,null,'efectiva',null,'Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',14),
 ('plazo_fijo','sistema','Sistema financiero (BCE)','Depósito a plazo','181 a 360 días',5.09,null,'efectiva',null,'Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',15),
 ('plazo_fijo','sistema','Sistema financiero (BCE)','Depósito a plazo','361 días o más',6.26,null,'efectiva',null,'Banco Central del Ecuador · tasas de septiembre 2026','https://asobanca.org.ec/wp-content/uploads/2026/09/Tasas-efectivas-maximas-SEPTIEMBRE-2026-2.pdf','2026-09-01',16)
on conflict (tipo, entidad, producto, plazo) do nothing;

-- ── Banco Bolivariano (tarifario vigente desde el 1 de noviembre de 2026) ──
insert into public.tasas_financieras (tipo, categoria_entidad, entidad, producto, plazo, tasa, tasa_max, tipo_tasa, condicion, fuente, fuente_url, fecha_dato, orden) values
 ('hipotecario','banco','Banco Bolivariano','Credimax Hipotecario · primera vivienda','',8.60,null,'efectiva','Hasta 20 años · cuota inicial 20 % · precio de venta máximo US$ 800.000','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',20),
 ('hipotecario','banco','Banco Bolivariano','Credimax Hipotecario · vivienda usada','',8.60,null,'efectiva','Hasta 15 años · cuota inicial 20 % · inmueble de máx. 15 años de antigüedad','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',21),
 ('ahorro','banco','Banco Bolivariano','Cuenta de ahorros','',0.01,null,'efectiva','Todos los rangos de saldo','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',20),
 ('ahorro','banco','Banco Bolivariano','Cuenta Junior / Kids','',1.51,null,'efectiva','Desde US$ 1','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',21),
 ('ahorro','banco','Banco Bolivariano','Cuenta Más · tasa base','',3.05,null,'efectiva','Más una bonificación de 2,02 % si se cumple el plazo fijado','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',22),
 ('plazo_fijo','banco','Banco Bolivariano','Depósito a plazo','31 a 60 días',2.73,null,'efectiva','Montos menores a US$ 50.000 · más monto, más tasa','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',20),
 ('plazo_fijo','banco','Banco Bolivariano','Depósito a plazo','61 a 90 días',2.83,null,'efectiva','Montos menores a US$ 50.000','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',21),
 ('plazo_fijo','banco','Banco Bolivariano','Depósito a plazo','91 a 120 días',2.93,null,'efectiva','Montos menores a US$ 50.000','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',22),
 ('plazo_fijo','banco','Banco Bolivariano','Depósito a plazo','121 a 180 días',3.02,null,'efectiva','Montos menores a US$ 50.000','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',23),
 ('plazo_fijo','banco','Banco Bolivariano','Depósito a plazo','181 a 360 días',3.25,null,'efectiva','Montos menores a US$ 50.000','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',24),
 ('plazo_fijo','banco','Banco Bolivariano','Depósito a plazo','361 días o más',3.50,null,'efectiva','Montos menores a US$ 50.000','Banco Bolivariano · tasas vigentes desde 01/11/2026','https://portalbb-multimedia.bolivariano.com/docs/default-source/general-pdf/gobierno-corporativo/transparencia-de-la-informaci%C3%B3n/tasasoficinas_01112026.pdf','2026-11-01',25)
on conflict (tipo, entidad, producto, plazo) do nothing;

-- ── Banco Pichincha (tarifario web de noviembre 2026; tasa = mínima y tasa_max = máxima según monto, en agencia) ──
insert into public.tasas_financieras (tipo, categoria_entidad, entidad, producto, plazo, tasa, tasa_max, tipo_tasa, condicion, fuente, fuente_url, fecha_dato, orden) values
 ('ahorro','banco','Banco Pichincha','Ahorro Flexible','',4.75,null,'efectiva','Desde US$ 0,01 · revisa las notas del tarifario para condiciones','Banco Pichincha · tarifario web noviembre 2026','https://www.pichincha.com/sites/default/files/documents/2026-10/tarifario-web-noviembre-2026.pdf','2026-11-01',30),
 ('ahorro','banco','Banco Pichincha','Cuenta Joven Digital','',4.75,null,'efectiva','Desde US$ 0,01 · revisa las notas del tarifario para condiciones','Banco Pichincha · tarifario web noviembre 2026','https://www.pichincha.com/sites/default/files/documents/2026-10/tarifario-web-noviembre-2026.pdf','2026-11-01',31),
 ('ahorro','banco','Banco Pichincha','Cuenta Transaccional','',0.01,null,'efectiva','Desde US$ 0,01','Banco Pichincha · tarifario web noviembre 2026','https://www.pichincha.com/sites/default/files/documents/2026-10/tarifario-web-noviembre-2026.pdf','2026-11-01',32),
 ('plazo_fijo','banco','Banco Pichincha','Depósito a plazo (en agencia)','31 a 60 días',2.55,4.20,'efectiva','Varía según el monto: la tasa menor aplica a montos bajos y la mayor a montos altos','Banco Pichincha · tarifario web noviembre 2026','https://www.pichincha.com/sites/default/files/documents/2026-10/tarifario-web-noviembre-2026.pdf','2026-11-01',30),
 ('plazo_fijo','banco','Banco Pichincha','Depósito a plazo (en agencia)','91 a 120 días',2.95,4.55,'efectiva','Varía según el monto','Banco Pichincha · tarifario web noviembre 2026','https://www.pichincha.com/sites/default/files/documents/2026-10/tarifario-web-noviembre-2026.pdf','2026-11-01',31),
 ('plazo_fijo','banco','Banco Pichincha','Depósito a plazo (en agencia)','181 a 240 días',3.55,5.00,'efectiva','Varía según el monto','Banco Pichincha · tarifario web noviembre 2026','https://www.pichincha.com/sites/default/files/documents/2026-10/tarifario-web-noviembre-2026.pdf','2026-11-01',32),
 ('plazo_fijo','banco','Banco Pichincha','Depósito a plazo (en agencia)','301 a 360 días',4.00,5.35,'efectiva','Varía según el monto','Banco Pichincha · tarifario web noviembre 2026','https://www.pichincha.com/sites/default/files/documents/2026-10/tarifario-web-noviembre-2026.pdf','2026-11-01',33),
 ('plazo_fijo','banco','Banco Pichincha','Depósito a plazo (en agencia)','361 días o más',4.10,5.55,'efectiva','Varía según el monto','Banco Pichincha · tarifario web noviembre 2026','https://www.pichincha.com/sites/default/files/documents/2026-10/tarifario-web-noviembre-2026.pdf','2026-11-01',34)
on conflict (tipo, entidad, producto, plazo) do nothing;
