-- Etapa 1. Todas as tabelas com clinic_id ficam sob RLS (ver o bloco final).
create extension if not exists btree_gist;

-- ───────── Plataforma (fora do escopo de uma clínica) ─────────
create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique check (email = lower(email)),
  phone text,
  password_hash text not null,
  terms_version text,
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table files (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid,
  kind text not null check (kind in ('logo','foto','exame')),
  mime text not null,
  name text not null,
  bytes bytea not null,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (clinic_id, id)
);

create table clinics (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,40}$'),
  name text not null,
  legal_name text, cnpj text, crmv text,
  phone text, whatsapp text, email text, address text,
  brand_color text not null default '#0f4c4f' check (brand_color ~ '^#[0-9a-f]{6}$'),
  logo_file_id uuid references files(id) on delete set null,
  timezone text not null default 'America/Sao_Paulo',
  -- { "1": [["08:00","12:00"],["13:30","18:00"]], ... } com 0 = domingo
  hours jsonb not null default '{"1":[["08:00","12:00"],["13:30","18:00"]],"2":[["08:00","12:00"],["13:30","18:00"]],"3":[["08:00","12:00"],["13:30","18:00"]],"4":[["08:00","12:00"],["13:30","18:00"]],"5":[["08:00","12:00"],["13:30","18:00"]],"6":[["08:00","12:00"]]}',
  offer_minutes int not null default 60 check (offer_minutes between 5 and 1440),
  plan text not null default 'hospitalar' check (plan in ('essencial','profissional','hospitalar')),
  created_at timestamptz not null default now()
);
alter table files add foreign key (clinic_id) references clinics(id) on delete cascade deferrable initially deferred;

create table memberships (
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('admin','veterinario','recepcao','auxiliar')),
  is_vet boolean not null default false,
  crmv text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (clinic_id, user_id)
);

create table sessions (
  token_hash bytea primary key,
  user_id uuid not null references users(id) on delete cascade,
  scope text not null check (scope in ('clinica','tutor')),
  clinic_id uuid references clinics(id) on delete cascade,
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  user_agent text
);
create index on sessions (user_id);

create table password_resets (
  token_hash bytea primary key,
  user_id uuid not null references users(id) on delete cascade,
  scope text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table auth_attempts (
  key text not null,
  at timestamptz not null default now()
);
create index on auth_attempts (key, at);

-- Convites de equipe, tutor e familiar: o token é lido antes de existir contexto de clínica.
create table invites (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea not null unique,
  kind text not null check (kind in ('equipe','tutor','familiar')),
  clinic_id uuid not null references clinics(id) on delete cascade,
  tutor_id uuid,
  pet_ids uuid[],
  role text, is_vet boolean, crmv text,
  name text, email text,
  created_by uuid references users(id),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  pet_id uuid,
  kind text not null,
  title text not null,
  body text,
  link text,
  dedupe text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe)
);
create index on notifications (user_id, created_at desc);

-- ───────── Dados da clínica ─────────
create table tutors (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  name text not null,
  email text, phone text, cpf text, address text, notes text,
  created_at timestamptz not null default now(),
  unique (clinic_id, id),
  unique (clinic_id, user_id)
);

create table pets (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  tutor_id uuid not null,
  name text not null,
  species text not null check (species in ('cao','gato','ave','roedor','reptil','outro')),
  breed text, sex text check (sex in ('macho','femea')), neutered boolean,
  birth_date date, color text, microchip text, allergies text,
  photo_file_id uuid,
  deceased_at date,
  created_at timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, tutor_id) references tutors(clinic_id, id),
  foreign key (clinic_id, photo_file_id) references files(clinic_id, id)
);
create unique index pets_microchip on pets (clinic_id, microchip) where microchip is not null;
create index on pets (clinic_id, tutor_id);
alter table files add foreign key (clinic_id, pet_id) references pets(clinic_id, id) deferrable initially deferred;

create table pet_caregivers (
  clinic_id uuid not null,
  pet_id uuid not null,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (pet_id, user_id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id) on delete cascade
);
create index on pet_caregivers (user_id);

create table services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  minutes int not null check (minutes between 5 and 480),
  price_cents int not null default 0 check (price_cents >= 0),
  online boolean not null default true,
  active boolean not null default true,
  unique (clinic_id, id)
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  service_id uuid not null,
  vet_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  status text not null default 'agendado'
    check (status in ('agendado','confirmado','em_espera','em_atendimento','concluido','cancelado','faltou')),
  squeeze_in boolean not null default false,
  origin text not null default 'clinica' check (origin in ('clinica','app','lista_espera')),
  reason text,
  cancel_reason text,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  foreign key (clinic_id, service_id) references services(clinic_id, id),
  foreign key (clinic_id, vet_id) references memberships(clinic_id, user_id),
  -- O banco garante que um profissional nunca tenha dois horários sobrepostos, exceto encaixes.
  constraint no_overlap exclude using gist (
    clinic_id with =, vet_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status not in ('cancelado','faltou') and not squeeze_in)
);
create index on appointments (clinic_id, starts_at);
create index on appointments (pet_id, starts_at desc);

create table waitlist (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  service_id uuid not null,
  vet_id uuid,
  date_from date not null,
  date_to date not null check (date_to >= date_from),
  period text not null default 'qualquer' check (period in ('manha','tarde','qualquer')),
  status text not null default 'aguardando' check (status in ('aguardando','atendido','removido')),
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  foreign key (clinic_id, service_id) references services(clinic_id, id),
  foreign key (clinic_id, vet_id) references memberships(clinic_id, user_id)
);

create table slot_offers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  waitlist_id uuid not null,
  pet_id uuid not null,
  vet_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- fim da vaga original: se a oferta cair, o próximo interessado concorre à vaga inteira
  slot_ends_at timestamptz not null,
  expires_at timestamptz not null,
  status text not null default 'aberta' check (status in ('aberta','aceita','recusada','expirada')),
  created_at timestamptz not null default now(),
  foreign key (clinic_id, waitlist_id) references waitlist(clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  constraint one_open_offer exclude using gist (
    clinic_id with =, vet_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status = 'aberta')
);

create table records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  appointment_id uuid,
  vet_id uuid not null,
  status text not null default 'rascunho' check (status in ('rascunho','finalizado')),
  complaint text, anamnesis text, exam text, diagnosis text, conduct text,
  guidance text,          -- orientações, visíveis ao tutor
  internal_notes text,    -- nunca sai da clínica
  weight_kg numeric(6,2) check (weight_kg > 0), temperature_c numeric(4,1), heart_rate int, resp_rate int,
  created_at timestamptz not null default now(),
  finalized_at timestamptz,
  unique (clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  foreign key (clinic_id, appointment_id) references appointments(clinic_id, id),
  foreign key (clinic_id, vet_id) references memberships(clinic_id, user_id)
);
create unique index on records (appointment_id) where appointment_id is not null;
create index on records (pet_id, created_at desc);

create table record_addenda (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  record_id uuid not null,
  pet_id uuid not null,
  author_id uuid not null references users(id),
  body text not null,
  created_at timestamptz not null default now(),
  foreign key (clinic_id, record_id) references records(clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);

-- Prontuário finalizado é imutável: correções entram como adendo.
create function lock_final_record() returns trigger language plpgsql as $$
begin
  if old.status = 'finalizado' then
    raise exception 'Prontuário finalizado não pode ser alterado' using errcode = 'P0403';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger records_lock before update or delete on records for each row execute function lock_final_record();
create function deny_change() returns trigger language plpgsql as $$
begin raise exception 'Registro permanente' using errcode = 'P0403'; end $$;
create trigger addenda_lock before update or delete on record_addenda for each row execute function deny_change();

create table weights (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  kg numeric(6,2) not null check (kg > 0),
  measured_on date not null,
  source text not null default 'clinica' check (source in ('clinica','tutor')),
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);
create index on weights (pet_id, measured_on);

create table vaccinations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  vaccine text not null,
  manufacturer text, lot text, lot_expires_on date,
  applied_on date not null,
  next_due_on date check (next_due_on > applied_on),
  vet_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  foreign key (clinic_id, vet_id) references memberships(clinic_id, user_id)
);
create index on vaccinations (pet_id, applied_on desc);

create table prescriptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  record_id uuid,
  vet_id uuid not null,
  notes text,
  status text not null default 'ativa' check (status in ('ativa','suspensa')),
  issued_at timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  foreign key (clinic_id, record_id) references records(clinic_id, id),
  foreign key (clinic_id, vet_id) references memberships(clinic_id, user_id)
);
create index on prescriptions (pet_id, issued_at desc);

create table prescription_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  prescription_id uuid not null,
  position int not null,
  medication text not null,
  dose text not null,
  route text not null,
  every_hours int not null check (every_hours between 1 and 720),
  days int not null check (days between 1 and 180),
  starts_at timestamptz not null,
  instructions text,
  unique (clinic_id, id),
  foreign key (clinic_id, prescription_id) references prescriptions(clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);

-- Uma linha por dose prevista. given_at só é gravado uma vez, o que impede dose em duplicidade.
create table doses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  item_id uuid not null,
  due_at timestamptz not null,
  given_at timestamptz,
  given_by uuid references users(id),
  note text,
  unique (item_id, due_at),
  foreign key (clinic_id, item_id) references prescription_items(clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);
create index on doses (pet_id, due_at);

create table exams (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  record_id uuid,
  name text not null,
  status text not null default 'solicitado' check (status in ('solicitado','liberado')),
  result text,
  file_id uuid,
  requested_by uuid references users(id),
  requested_at timestamptz not null default now(),
  released_at timestamptz,
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  foreign key (clinic_id, record_id) references records(clinic_id, id),
  foreign key (clinic_id, file_id) references files(clinic_id, id)
);
create index on exams (pet_id, requested_at desc);

create table followups (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  record_id uuid,
  question text not null,
  scheduled_at timestamptz not null,
  sent_at timestamptz,
  answer text check (answer in ('melhora','igual','contato')),
  comment text,
  answered_at timestamptz,
  answered_by uuid references users(id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  foreign key (clinic_id, record_id) references records(clinic_id, id)
);
create index on followups (scheduled_at) where sent_at is null;

create table quotes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  title text not null,
  notes text,
  valid_until date not null,
  status text not null default 'enviado' check (status in ('enviado','aprovado','recusado','cancelado')),
  total_cents int not null check (total_cents >= 0),
  decided_by uuid references users(id),
  decided_at timestamptz,
  decision_note text,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);

create table quote_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  quote_id uuid not null,
  position int not null,
  description text not null,
  qty numeric(8,2) not null check (qty > 0),
  unit_cents int not null check (unit_cents >= 0),
  foreign key (clinic_id, quote_id) references quotes(clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);

create table charges (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  quote_id uuid unique,
  appointment_id uuid,
  description text not null,
  amount_cents int not null check (amount_cents > 0),
  due_on date not null,
  paid_at timestamptz,
  method text check (method in ('pix','dinheiro','debito','credito','transferencia')),
  received_by uuid references users(id),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id),
  foreign key (clinic_id, quote_id) references quotes(clinic_id, id),
  foreign key (clinic_id, appointment_id) references appointments(clinic_id, id)
);

create table hospitalizations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  bed text not null,
  reason text not null,
  admitted_at timestamptz not null default now(),
  discharged_at timestamptz,
  discharge_notes text,
  created_by uuid references users(id),
  unique (clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);
create unique index one_pet_per_bed on hospitalizations (clinic_id, lower(bed)) where discharged_at is null;
create unique index one_active_stay on hospitalizations (pet_id) where discharged_at is null;

create table bulletins (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null,
  pet_id uuid not null,
  hospitalization_id uuid not null,
  condition text not null check (condition in ('melhorando','estavel','atencao','critico')),
  body text not null,
  published boolean not null default true,
  author_id uuid not null references users(id),
  created_at timestamptz not null default now(),
  foreign key (clinic_id, hospitalization_id) references hospitalizations(clinic_id, id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);

-- Central de pendências
create table tasks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  pet_id uuid,
  kind text not null check (kind in ('acompanhamento','agendamento','orcamento','cadastro','privacidade','lista_espera')),
  urgent boolean not null default false,
  title text not null,
  detail text,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references users(id),
  foreign key (clinic_id, pet_id) references pets(clinic_id, id)
);
create index on tasks (clinic_id, created_at) where done_at is null;

create table audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  at timestamptz not null default now()
);
create index on audit_log (clinic_id, at desc);

-- O token é lido antes de existir contexto de clínica. Um passaporte por animal.
create table passports (
  pet_id uuid primary key,
  clinic_id uuid not null,
  token text not null unique,
  active boolean not null default true,
  show_phone boolean not null default true,
  foreign key (clinic_id, pet_id) references pets(clinic_id, id) on delete cascade
);

-- ───────── Contexto e isolamento ─────────
create function app_clinic() returns uuid language sql stable as
  $$ select nullif(current_setting('app.clinic_id', true), '')::uuid $$;
create function app_tutor() returns uuid language sql stable as
  $$ select nullif(current_setting('app.tutor_user', true), '')::uuid $$;

-- SECURITY DEFINER: resolvem o vínculo sem depender das políticas que elas próprias alimentam.
create function tutor_access(uid uuid)
returns table (clinic_id uuid, tutor_id uuid, pet_id uuid, owner boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.clinic_id, t.id, p.id, true from tutors t left join pets p on p.tutor_id = t.id where t.user_id = uid
  union all
  select c.clinic_id, null::uuid, c.pet_id, false from pet_caregivers c where c.user_id = uid
$$;
create function app_pets(only_owned boolean) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(pet_id) filter (where pet_id is not null and (owner or not only_owned)), '{}')
  from tutor_access(app_tutor()) where clinic_id = app_clinic()
$$;
-- Pessoas que recebem avisos sobre um animal
create function pet_people(pid uuid) returns table (user_id uuid, owner boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.user_id, true from pets p join tutors t on t.id = p.tutor_id
    where p.id = pid and p.clinic_id = app_clinic() and t.user_id is not null
  union
  select c.user_id, false from pet_caregivers c where c.pet_id = pid and c.clinic_id = app_clinic()
$$;
-- Horários ocupados, sem revelar de quem são
create function busy_ranges(a timestamptz, b timestamptz) returns table (vet_id uuid, during tstzrange)
language sql stable security definer set search_path = public, pg_temp as $$
  select vet_id, tstzrange(starts_at, ends_at) from appointments
    where clinic_id = app_clinic() and status not in ('cancelado','faltou') and starts_at < b and ends_at > a
  union all
  select vet_id, tstzrange(starts_at, ends_at) from slot_offers
    where clinic_id = app_clinic() and status = 'aberta' and expires_at > now() and starts_at < b and ends_at > a
$$;

do $$
declare t text;
begin
  foreach t in array array['files','tutors','pets','pet_caregivers','services','appointments','waitlist','slot_offers',
    'records','record_addenda','weights','vaccinations','prescriptions','prescription_items','doses','exams','followups',
    'quotes','quote_items','charges','hospitalizations','bulletins','tasks','audit_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy clinica on %I using (clinic_id = app_clinic()) with check (clinic_id = app_clinic())', t);
  end loop;
  -- Em sessão de tutor, uma segunda barreira limita as linhas aos animais dele.
  foreach t in array array['appointments','waitlist','slot_offers','records','record_addenda','weights','vaccinations',
    'prescriptions','prescription_items','doses','exams','followups','hospitalizations','bulletins','pet_caregivers'] loop
    execute format('create policy tutor on %I as restrictive using (app_tutor() is null or pet_id = any((select app_pets(false))::uuid[]))', t);
  end loop;
  foreach t in array array['quotes','quote_items','charges'] loop
    execute format('create policy tutor on %I as restrictive using (app_tutor() is null or pet_id = any((select app_pets(true))::uuid[]))', t);
  end loop;
end $$;
create policy tutor on tutors as restrictive using (app_tutor() is null or user_id = app_tutor());
create policy tutor on pets as restrictive for select using (app_tutor() is null or id = any((select app_pets(false))::uuid[]));
create policy tutor_ins on pets as restrictive for insert with check (app_tutor() is null or tutor_id in (select id from tutors where user_id = app_tutor()));
create policy tutor_upd on pets as restrictive for update using (app_tutor() is null or id = any((select app_pets(true))::uuid[]));
create policy tutor on files as restrictive for select using (app_tutor() is null or kind = 'logo' or pet_id = any((select app_pets(false))::uuid[]));
create policy publicado on records as restrictive for select using (app_tutor() is null or status = 'finalizado');
create policy publicado on exams as restrictive for select using (app_tutor() is null or status = 'liberado');
create policy publicado on bulletins as restrictive for select using (app_tutor() is null or published);
create policy interno on tasks as restrictive for select using (app_tutor() is null);
create policy interno on audit_log as restrictive for select using (app_tutor() is null);
