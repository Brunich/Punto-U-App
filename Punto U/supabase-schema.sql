create extension if not exists pgcrypto;

create table if not exists public.usuarios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  created_at timestamptz default now()
);

alter table public.usuarios add column if not exists avatar text;
alter table public.usuarios add column if not exists matricula text;
alter table public.usuarios add column if not exists matricula_hash text;
alter table public.usuarios add column if not exists matricula_last4 text;
alter table public.usuarios add column if not exists facultad text;
alter table public.usuarios add column if not exists anio text;
alter table public.usuarios add column if not exists bio text;
alter table public.usuarios add column if not exists photo_url text;
alter table public.usuarios add column if not exists social_status text;
alter table public.usuarios add column if not exists u_points integer default 50;
alter table public.usuarios add column if not exists rating numeric default 0;
alter table public.usuarios add column if not exists total_reviews integer default 0;
alter table public.usuarios add column if not exists quests_posted integer default 0;
alter table public.usuarios add column if not exists quests_done integer default 0;
alter table public.usuarios add column if not exists last_seen_at timestamptz;
alter table public.usuarios add column if not exists updated_at timestamptz default now();

create unique index if not exists usuarios_matricula_unique
  on public.usuarios (matricula)
  where matricula is not null and matricula <> '';

create unique index if not exists usuarios_matricula_hash_unique
  on public.usuarios (matricula_hash)
  where matricula_hash is not null and matricula_hash <> '';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'usuarios_u_points_check') then
    alter table public.usuarios add constraint usuarios_u_points_check check (u_points between 0 and 100000);
  end if;
end $$;

create table if not exists public.misiones (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  user_id uuid references public.usuarios(id) on delete cascade,
  created_at timestamptz default now()
);

alter table public.misiones add column if not exists descripcion text;
alter table public.misiones add column if not exists reward numeric not null default 0;
alter table public.misiones add column if not exists reward_type text not null default 'money';
alter table public.misiones add column if not exists u_points integer default 0;
alter table public.misiones add column if not exists edificio text;
alter table public.misiones add column if not exists salon text;
alter table public.misiones add column if not exists es_linea boolean default false;
alter table public.misiones add column if not exists building_id text;
alter table public.misiones add column if not exists lat numeric;
alter table public.misiones add column if not exists lng numeric;
alter table public.misiones add column if not exists user_nombre text;
alter table public.misiones add column if not exists user_avatar text;
alter table public.misiones add column if not exists user_rating numeric default 0;
alter table public.misiones add column if not exists image_url text;
alter table public.misiones add column if not exists accepted_by uuid references public.usuarios(id) on delete set null;
alter table public.misiones add column if not exists accepted_by_nombre text;
alter table public.misiones add column if not exists accepted_at timestamptz;
alter table public.misiones add column if not exists completed_at timestamptz;
alter table public.misiones add column if not exists canceled_at timestamptz;
alter table public.misiones add column if not exists estado text not null default 'abierta';
alter table public.misiones add column if not exists tags text[] default '{}';
alter table public.misiones add column if not exists updated_at timestamptz default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'misiones_accepted_by_fkey'
  ) then
    alter table public.misiones
      add constraint misiones_accepted_by_fkey
      foreign key (accepted_by) references public.usuarios(id) on delete set null;
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'misiones_reward_type_check') then
    alter table public.misiones add constraint misiones_reward_type_check check (reward_type in ('money', 'time', 'study'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'misiones_estado_check') then
    alter table public.misiones add constraint misiones_estado_check check (estado in ('abierta', 'en_curso', 'completada', 'cancelada'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'misiones_reward_check') then
    alter table public.misiones add constraint misiones_reward_check check (reward between 1 and 5000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'misiones_u_points_check') then
    alter table public.misiones add constraint misiones_u_points_check check (u_points between 0 and 100000);
  end if;
end $$;

create table if not exists public.comentarios (
  id uuid primary key default gen_random_uuid(),
  mision_id uuid references public.misiones(id) on delete cascade,
  user_id uuid references public.usuarios(id) on delete cascade,
  texto text not null,
  created_at timestamptz default now()
);

alter table public.comentarios add column if not exists user_nombre text;
alter table public.comentarios add column if not exists user_avatar text;
alter table public.comentarios add column if not exists image_url text;

create table if not exists public.mensajes (
  id uuid primary key default gen_random_uuid(),
  de_user_id uuid references public.usuarios(id) on delete cascade,
  para_user_id uuid references public.usuarios(id) on delete cascade,
  texto text not null,
  created_at timestamptz default now()
);

alter table public.mensajes add column if not exists image_url text;
alter table public.mensajes add column if not exists read_at timestamptz;

create table if not exists public.u_points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.usuarios(id) on delete cascade,
  mision_id uuid references public.misiones(id) on delete set null,
  amount integer not null,
  reason text not null,
  created_at timestamptz default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'u_points_ledger_amount_check') then
    alter table public.u_points_ledger add constraint u_points_ledger_amount_check check (amount between -100000 and 100000);
  end if;
end $$;

create table if not exists public.resenas (
  id uuid primary key default gen_random_uuid(),
  de_user_id uuid references public.usuarios(id) on delete cascade,
  para_user_id uuid references public.usuarios(id) on delete cascade,
  estrellas integer not null,
  texto text not null,
  created_at timestamptz default now()
);

alter table public.resenas add column if not exists de_nombre text;
alter table public.resenas add column if not exists de_avatar text;
alter table public.resenas add column if not exists tipo text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'resenas_estrellas_check') then
    alter table public.resenas add constraint resenas_estrellas_check check (estrellas between 1 and 5);
  end if;
end $$;

alter table public.usuarios enable row level security;
alter table public.misiones enable row level security;
alter table public.comentarios enable row level security;
alter table public.mensajes enable row level security;
alter table public.resenas enable row level security;
alter table public.u_points_ledger enable row level security;

create or replace view public.perfiles_publicos as
select
  id, nombre, avatar, photo_url, matricula_last4, facultad, anio, bio,
  rating, total_reviews, quests_posted, quests_done, u_points, social_status, created_at
from public.usuarios;

do $$
declare
  p record;
begin
  for p in
    select * from (values
      ('usuarios', 'usuarios lectura anonima', 'select', 'true', null),
      ('usuarios', 'usuarios insercion anonima', 'insert', null, 'true'),
      ('usuarios', 'usuarios actualizacion anonima', 'update', 'true', null),
      ('misiones', 'misiones lectura anonima', 'select', 'true', null),
      ('misiones', 'misiones insercion anonima', 'insert', null, 'true'),
      ('misiones', 'misiones actualizacion anonima', 'update', 'true', null),
      ('comentarios', 'comentarios lectura anonima', 'select', 'true', null),
      ('comentarios', 'comentarios insercion anonima', 'insert', null, 'true'),
      ('mensajes', 'mensajes lectura anonima', 'select', 'true', null),
      ('mensajes', 'mensajes insercion anonima', 'insert', null, 'true'),
      ('resenas', 'resenas lectura anonima', 'select', 'true', null),
      ('resenas', 'resenas insercion anonima', 'insert', null, 'true'),
      ('u_points_ledger', 'u_points lectura anonima', 'select', 'true', null)
    ) as x(tabla, nombre, accion, using_expr, check_expr)
  loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = p.tabla and policyname = p.nombre
    ) then
      execute format(
        'create policy %I on public.%I for %s %s %s',
        p.nombre,
        p.tabla,
        p.accion,
        case when p.using_expr is null then '' else 'using (' || p.using_expr || ')' end,
        case when p.check_expr is null then '' else 'with check (' || p.check_expr || ')' end
      );
    end if;
  end loop;
end $$;
