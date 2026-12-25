-- Ejecutar en una base local desechable, con el esquema de Auth y ambas migraciones aplicadas.
begin;
set local plpgsql.check_asserts = on;
set local role supabase_auth_admin;
do $$
begin
 assert public.pu_before_signup('{"user":{"email":"test@uanl.edu.mx"}}')='{}'::jsonb;
 assert public.pu_before_signup('{"user":{"email":"test@uanl.edu.mx.example.org"}}') ? 'error';
 assert public.pu_before_signup('{}') ? 'error';
end $$;
reset role;
insert into auth.users (id,email,email_confirmed_at) values
 ('10000000-0000-4000-8000-000000000001','qa-ana@uanl.edu.mx',now()),
 ('10000000-0000-4000-8000-000000000002','qa-luis@uanl.edu.mx',now()),
 ('10000000-0000-4000-8000-000000000003','qa-eva@uanl.edu.mx',now()),
 ('10000000-0000-4000-8000-000000000004','qa-otro@otro.uanl.edu.mx',now()),
 ('10000000-0000-4000-8000-000000000005','qa-pendiente@uanl.edu.mx',null);

set local role anon;
do $$
begin
  begin perform id from public.usuarios; raise exception 'anonymous profiles'; exception when insufficient_privilege then null; end;
  begin perform * from public.perfiles_publicos; raise exception 'anonymous view'; exception when insufficient_privilege then null; end;
  begin perform public.pu_transition(gen_random_uuid(),'accept'); raise exception 'anonymous rpc'; exception when insufficient_privilege then null; end;
end $$;

set local role authenticated;
do $$
declare
  ana uuid := '10000000-0000-4000-8000-000000000001';
  luis uuid := '10000000-0000-4000-8000-000000000002';
  eva uuid := '10000000-0000-4000-8000-000000000003';
  uid uuid;
  job public.misiones;
  review_row public.resenas;
  who text;
begin
  for i in 4..5 loop
    perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-00000000000'||i,true);
    begin
      insert into public.usuarios(id,nombre,avatar,facultad,anio) values(auth.uid(),'Test','T','FIME','1');
      raise exception 'unconfirmed or external user';
    exception when insufficient_privilege then null; end;
  end loop;

  foreach uid in array array[ana,luis,eva] loop
    perform set_config('request.jwt.claim.sub',uid::text,true);
    who := case uid when ana then 'Ana' when luis then 'Luis' else 'Eva' end;
    insert into public.usuarios(id,nombre,avatar,facultad,anio)
      values(uid,who,left(who,1),'FIME','1') returning nombre into who;
    assert (select u_points=0 from public.usuarios where id=uid);
  end loop;
  begin perform matricula from public.usuarios; raise exception 'matricula'; exception when insufficient_privilege then null; end;
  begin update public.usuarios set u_points=500 where id=eva; raise exception 'counter edit'; exception when insufficient_privilege then null; end;
  update public.usuarios set bio='wrong' where id=ana;
  assert not found;
  perform set_config('request.jwt.claim.sub',ana::text,true);
  update public.usuarios set bio='hello' where id=ana;
  assert found;
  begin
    insert into public.misiones(titulo,reward,reward_type,user_id,es_linea) values('Invalid',0.30,'time',ana,true);
    raise exception 'bad time';
  exception when check_violation then null; end;
  begin
    insert into public.misiones(titulo,reward,reward_type,user_id,es_linea) values('Invalid',1.111,'money',ana,true);
    raise exception 'bad amount';
  exception when check_violation then null; end;
  insert into public.misiones(titulo,reward,reward_type,user_id,es_linea,building_id,user_nombre,u_points,estado)
    values('QA study',0.25,'study',ana,true,'fime','wrong',999,'completada') returning * into job;
  assert job.estado='abierta' and job.u_points=10 and job.user_nombre='Ana' and job.building_id is null;
  assert (select quests_posted=1 from public.usuarios where id=ana);
  begin perform public.pu_transition(job.id,'accept'); raise exception 'self accept'; exception when insufficient_privilege then null; end;
  begin update public.misiones set estado='completada' where id=job.id; raise exception 'direct close'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',luis::text,true);
  select * into job from public.pu_transition(job.id,'accept');
  assert job.estado='en_curso' and job.accepted_by=luis;
  begin perform public.pu_transition(job.id,'complete'); raise exception 'self reward'; exception when insufficient_privilege then null; end;
  begin perform public.pu_review(job.id,4,'Too soon'); raise exception 'early review'; exception when insufficient_privilege then null; end;
  insert into public.comentarios(user_id,mision_id,user_nombre,texto) values(luis,job.id,'wrong','Hello') returning user_nombre into who;
  assert who='Luis';
  insert into public.mensajes(de_user_id,para_user_id,texto) values(luis,ana,'Private');
  perform set_config('request.jwt.claim.sub',eva::text,true);
  assert not exists(select id from public.mensajes where de_user_id=luis);
  begin
    insert into public.mensajes(de_user_id,para_user_id,texto) values(luis,ana,'Impersonation');
    raise exception 'forged message';
  exception when insufficient_privilege then null; end;
  begin perform public.pu_transition(job.id,'accept'); raise exception 'second accept'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',ana::text,true);
  assert (select count(*)=1 from public.mensajes where de_user_id=luis);
  select * into job from public.pu_transition(job.id,'complete');
  assert job.estado='completada';
  begin perform public.pu_transition(job.id,'complete'); raise exception 'double credit'; exception when insufficient_privilege then null; end;
  assert (select u_points=0 from public.usuarios where id=ana);
  assert (select u_points=10 and quests_done=1 from public.usuarios where id=luis);
  assert not exists(select id from public.u_points_ledger where mision_id=job.id);
  select * into review_row from public.pu_review(job.id,5,'Gracias');
  assert review_row.para_user_id=luis and review_row.tipo='como ayudante';
  begin perform public.pu_review(job.id,3,'Otra'); raise exception 'duplicate review'; exception when unique_violation then null; end;
  assert (select rating=5 and total_reviews=1 from public.usuarios where id=luis);
  perform set_config('request.jwt.claim.sub',eva::text,true);
  begin perform public.pu_review(job.id,1,'Otra'); raise exception 'non-participant'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',luis::text,true);
  assert (select count(*)=1 and sum(amount)=10 from public.u_points_ledger where mision_id=job.id);
  select * into review_row from public.pu_review(job.id,4,'Muy bien');
  assert review_row.para_user_id=ana and review_row.tipo='como solicitante';
  assert (select rating=4 and total_reviews=1 from public.usuarios where id=ana);
  insert into public.misiones(titulo,reward,reward_type,user_id,es_linea,building_id)
    values('QA presencial',12.50,'money',luis,false,'fime') returning * into job;
  select * into job from public.pu_transition(job.id,'cancel');
  assert job.estado='cancelada';
end $$;
rollback;
