-- Ejecutar después del esquema inicial, en una sola transacción.
-- pu_private no debe incluirse entre los esquemas expuestos por la API.
begin;

create schema if not exists pu_private;
revoke all on schema pu_private from public, anon, authenticated;
grant usage on schema pu_private to authenticated;

-- La columna se crea vacía. Solo las altas posteriores obtienen una sesión asociada.
alter table public.usuarios add column if not exists auth_user_id uuid references auth.users(id) on delete set null;
alter table public.usuarios alter column auth_user_id set default auth.uid();
alter table public.usuarios alter column u_points set default 0;
alter table public.resenas add column if not exists mision_id uuid references public.misiones(id);
alter table public.misiones drop constraint if exists misiones_reward_check;
alter table public.misiones add constraint misiones_reward_check check (
  (reward_type = 'money' and reward between 1 and 5000 and reward = round(reward, 2))
  or (reward_type in ('time','study') and reward between 0.25 and 8 and mod(reward,0.25) = 0)
) not valid;

create unique index if not exists pu_auth_profile on public.usuarios(auth_user_id);
create unique index if not exists pu_review_once on public.resenas(mision_id, de_user_id) where mision_id is not null;
create unique index if not exists pu_reward_once on public.u_points_ledger(mision_id) where reason = 'pu_completed';
create index if not exists pu_received on public.resenas(para_user_id, created_at desc);
create index if not exists pu_authored on public.resenas(de_user_id);
create index if not exists pu_sent on public.mensajes(de_user_id,created_at);
create index if not exists pu_inbox on public.mensajes(para_user_id,created_at);
create index if not exists pu_owner on public.misiones(user_id,created_at desc);
create index if not exists pu_helper on public.misiones(accepted_by,created_at desc);
create index if not exists pu_discussion on public.comentarios(mision_id,created_at);
create index if not exists pu_comments_by on public.comentarios(user_id);
create index if not exists pu_balance on public.u_points_ledger(user_id,created_at desc);
create index if not exists pu_ledger_mission on public.u_points_ledger(mision_id);

-- Esta migración sustituye las políticas de las seis tablas de Punto U.
do $$
declare p record;
begin
  for p in select tablename,policyname from pg_policies where schemaname='public'
    and tablename in ('usuarios','misiones','comentarios','mensajes','resenas','u_points_ledger')
  loop
    execute format('drop policy %I on public.%I',p.policyname,p.tablename);
  end loop;
end $$;

revoke all on public.perfiles_publicos, public.usuarios, public.misiones, public.comentarios,
  public.mensajes, public.resenas, public.u_points_ledger from public, anon, authenticated;
alter view public.perfiles_publicos set (security_invoker = true);

-- Se consulta la confirmación de Auth, nunca los metadatos editables del perfil.
create or replace function pu_private.verified_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users
  where id = (select auth.uid()) and email_confirmed_at is not null
    and lower(email) ~ '^[^@[:space:]]+@uanl[.]edu[.]mx$'
    and deleted_at is null and (banned_until is null or banned_until <= now())
$$;

create or replace function pu_private.member_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.usuarios where id = (select pu_private.verified_id()) and auth_user_id = id
$$;

grant select(id,nombre,avatar,photo_url,facultad,anio,bio,rating,total_reviews,quests_posted,
  quests_done,u_points,social_status,created_at), insert(id,nombre,avatar,facultad,anio),
  update(bio,social_status,photo_url) on public.usuarios to authenticated;

create policy pu_profile_read on public.usuarios for select to authenticated using (
  auth_user_id = id and (id = (select pu_private.verified_id()) or (select pu_private.member_id()) is not null)
);
create policy pu_profile_create on public.usuarios for insert to authenticated with check (
  id = (select pu_private.verified_id()) and auth_user_id = id
  and length(btrim(nombre)) between 1 and 60 and length(coalesce(avatar,'')) <= 8
  and length(btrim(facultad)) between 1 and 80 and length(btrim(anio)) between 1 and 40
);
create policy pu_profile_update on public.usuarios for update to authenticated
  using (id = (select pu_private.member_id()))
  with check (id = (select pu_private.member_id()) and length(coalesce(bio,'')) <= 800
    and length(coalesce(social_status,'')) <= 90 and octet_length(coalesce(photo_url,'')) <= 2000000);

grant select on public.misiones, public.comentarios, public.mensajes, public.resenas, public.u_points_ledger to authenticated;
grant insert(titulo,descripcion,reward,reward_type,u_points,edificio,salon,es_linea,building_id,lat,lng,
  user_id,user_nombre,user_avatar,user_rating,image_url,estado,tags) on public.misiones to authenticated;
grant insert(user_id,mision_id,user_nombre,user_avatar,texto) on public.comentarios to authenticated;
grant insert(de_user_id,para_user_id,texto) on public.mensajes to authenticated;

create policy pu_missions_read on public.misiones for select to authenticated using (
  (select pu_private.member_id()) is not null and user_id in (select id from public.usuarios)
);
create policy pu_missions_create on public.misiones for insert to authenticated with check (
  user_id = (select pu_private.member_id()) and length(btrim(titulo)) between 1 and 90
  and length(coalesce(descripcion,'')) <= 800 and octet_length(coalesce(image_url,'')) <= 2000000
  and length(coalesce(salon,'')) <= 120 and length(coalesce(edificio,'')) <= 120
  and cardinality(tags) <= 5 and octet_length(tags::text) <= 256
  and (es_linea or (es_linea = false and building_id in
    ('fime','fcfm','farq','fdr','facpya','ffyl','fic','fq','fcb','biblioteca','rectoria','estadio','cafeteria','deportes','medicina','psicologia')))
);
create policy pu_comments_read on public.comentarios for select to authenticated using (
  mision_id in (select id from public.misiones)
);
create policy pu_comments_send on public.comentarios for insert to authenticated with check (
  user_id = (select pu_private.member_id()) and length(btrim(texto)) between 1 and 450
  and mision_id in (select id from public.misiones)
);
create policy pu_chat_read on public.mensajes for select to authenticated using (
  de_user_id = (select pu_private.member_id()) or para_user_id = (select pu_private.member_id())
);
create policy pu_chat_send on public.mensajes for insert to authenticated with check (
  de_user_id = (select pu_private.member_id()) and para_user_id <> de_user_id
  and para_user_id in (select id from public.usuarios) and length(btrim(texto)) between 1 and 500
);
create policy pu_review_read on public.resenas for select to authenticated using (
  mision_id is not null and (select pu_private.member_id()) is not null
);
create policy pu_ledger_read on public.u_points_ledger for select to authenticated using (
  user_id = (select pu_private.member_id())
);

-- El nombre y la calificación publicados pertenecen al usuario que hizo la solicitud.
create or replace function pu_private.stamp_author() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor public.usuarios;
begin
  select * into strict actor from public.usuarios where id=pu_private.member_id();
  if actor.id is distinct from new.user_id then raise exception 'invalid author' using errcode='42501'; end if;
  new.user_nombre := actor.nombre;
  new.user_avatar := actor.avatar;
  if tg_table_name = 'misiones' then
    new.user_rating := actor.rating;
    new.u_points := 10;
    new.estado := 'abierta';
    if new.es_linea then
      new.building_id := null;
      new.lat := null;
      new.lng := null;
      new.salon := '';
    end if;
  end if;
  return new;
end $$;
create or replace trigger pu_mission_author before insert on public.misiones
  for each row execute function pu_private.stamp_author();
create or replace trigger pu_comment_author before insert on public.comentarios
  for each row execute function pu_private.stamp_author();

create or replace function pu_private.count_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.usuarios set quests_posted=quests_posted+1, updated_at=now()
    where id=new.user_id and id=pu_private.member_id();
  return new;
end $$;
create or replace trigger pu_post_count after insert on public.misiones
  for each row execute function pu_private.count_post();

create or replace function pu_private.transition(p_id uuid,p_action text) returns public.misiones
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := pu_private.member_id();
  job public.misiones;
begin
  if actor is null then raise exception 'membership required' using errcode='42501'; end if;
  select m.* into job from public.misiones m
    join public.usuarios u on m.user_id=u.id and u.auth_user_id=u.id
    where m.id=p_id for update of m;
  if not found then raise exception 'mission not found' using errcode='P0002'; end if;

  if p_action='accept' and job.estado='abierta' and actor<>job.user_id then
    update public.misiones set estado='en_curso',accepted_by=actor,accepted_at=now(),
      accepted_by_nombre=(select nombre from public.usuarios where id=actor), updated_at=now()
      where id=p_id returning * into job;
  elsif p_action='complete' and job.estado='en_curso' and actor=job.user_id and job.accepted_by<>actor then
    update public.usuarios set quests_done=quests_done+1, u_points=u_points+10, updated_at=now()
      where id=job.accepted_by and auth_user_id=id;
    if not found then raise exception 'helper unavailable'; end if;
    insert into public.u_points_ledger(user_id,mision_id,amount,reason)
      values(job.accepted_by,job.id,10,'pu_completed');
    update public.misiones set estado='completada',completed_at=now(),u_points=10,updated_at=now()
      where id=p_id returning * into job;
  elsif p_action='cancel' and actor=job.user_id and job.estado in ('abierta','en_curso') then
    update public.misiones set estado='cancelada',canceled_at=now(),updated_at=now()
      where id=p_id returning * into job;
  else
    raise exception 'invalid mission transition' using errcode='42501';
  end if;
  return job;
end $$;

create or replace function pu_private.review(p_id uuid,p_stars integer,p_text text) returns public.resenas
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := pu_private.member_id();
  job public.misiones;
  target uuid;
  result public.resenas;
begin
  if actor is null then raise exception 'membership required' using errcode='42501'; end if;
  if p_stars is null or p_stars not between 1 and 5 or length(btrim(coalesce(p_text,''))) not between 1 and 450 then
    raise exception 'invalid review' using errcode='22023';
  end if;
  select * into job from public.misiones where id=p_id and estado='completada'
    and user_id<>accepted_by and actor in (user_id,accepted_by);
  if not found then raise exception 'only completed mission participants may review' using errcode='42501'; end if;
  target := case when actor=job.user_id then job.accepted_by else job.user_id end;
  -- Serializar el promedio de todas las misiones de la misma persona.
  perform 1 from public.usuarios where id=target and auth_user_id=id for no key update;
  if not found then raise exception 'recipient unavailable'; end if;
  insert into public.resenas(mision_id,de_user_id,para_user_id,de_nombre,de_avatar,estrellas,texto,tipo)
    select p_id,actor,target,nombre,avatar,p_stars,btrim(p_text),
      case when target=job.user_id then 'como solicitante' else 'como ayudante' end
    from public.usuarios where id=actor returning * into result;
  update public.usuarios set (rating,total_reviews) = (
    select round(avg(estrellas),1), count(*)::integer from public.resenas
      where para_user_id=target and mision_id is not null
  ),updated_at=now() where id=target;
  return result;
end $$;

create or replace function public.pu_transition(p_id uuid,p_action text) returns public.misiones
language sql security invoker set search_path = '' as $$ select pu_private.transition(p_id,p_action) $$;
create or replace function public.pu_review(p_id uuid,p_stars integer,p_text text) returns public.resenas
language sql security invoker set search_path = '' as $$ select pu_private.review(p_id,p_stars,p_text) $$;

revoke all on all functions in schema pu_private from public,anon,authenticated;
revoke all on function public.pu_transition(uuid,text), public.pu_review(uuid,integer,text) from public,anon;
grant execute on function pu_private.verified_id(),pu_private.member_id(),
  pu_private.transition(uuid,text),pu_private.review(uuid,integer,text),
  public.pu_transition(uuid,text),public.pu_review(uuid,integer,text) to authenticated;
-- Seleccionar como Before User Created en Authentication > Hooks.
create or replace function public.pu_before_signup(event jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
  if lower(coalesce(event->'user'->>'email','')) !~ '^[^@[:space:]]+@uanl[.]edu[.]mx$' then
    return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','Usa tu correo @uanl.edu.mx.'));
  end if;
  return '{}'::jsonb;
end $$;
revoke all on function public.pu_before_signup(jsonb) from public,anon,authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.pu_before_signup(jsonb) to supabase_auth_admin;
notify pgrst, 'reload schema';
commit;
