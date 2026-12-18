-- DateOs: correcciones de la revisión de diciembre de 2026.
-- Idempotente: se puede aplicar sobre una base existente sin perder datos.
--   * reports.expires_at / closed_at / hidden_at: expiración por categoría,
--     cierre por votos «ya no ocurre» y ocultación por denuncias.
--   * report_flags: denuncias de la comunidad (una por persona y reporte).
--   * recovery_codes: código de recuperación de cuenta (solo el hash).

alter table reports add column if not exists expires_at timestamptz;
alter table reports add column if not exists closed_at timestamptz;
alter table reports add column if not exists hidden_at timestamptz;

-- Rellena la expiración de los reportes ya existentes según su categoría:
-- tráfico 6 h, seguridad 12 h, electricidad/agua/telecom 48 h, aseo/otros 72 h.
update reports
set expires_at = created_at + (
  case category
    when 'trafico' then interval '6 hours'
    when 'seguridad' then interval '12 hours'
    when 'electricidad' then interval '48 hours'
    when 'agua' then interval '48 hours'
    when 'telecom' then interval '48 hours'
    when 'aseo' then interval '72 hours'
    else interval '72 hours'
  end
)
where expires_at is null;

create table if not exists report_flags (
  report_id  text not null references reports (id) on delete cascade,
  user_id    text not null,
  reason     text not null check (reason in ('falso', 'ofensivo', 'spam', 'otro')),
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);

create table if not exists recovery_codes (
  user_id       text primary key,
  code_hash     text not null,
  attempts      integer not null default 0,
  created_at    timestamptz not null default now(),
  last_attempt_at timestamptz
);

create index if not exists reports_expires_idx on reports (expires_at);
create index if not exists reports_user_created_idx on reports (user_id, created_at desc);
create index if not exists report_votes_user_created_idx on report_votes (user_id, created_at desc);
create index if not exists report_flags_report_idx on report_flags (report_id);
create index if not exists report_flags_user_created_idx on report_flags (user_id, created_at desc);
