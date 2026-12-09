create table acrylic_auto.design_reviews (
 id uuid primary key,
 task_id text not null references acrylic_auto.jobs(task_id),
 operation text not null check (operation in ('edit','approve')),
 base_id uuid,
 expected_task_updated text not null,
 note text not null check (length(note) <= 3000),
 reference_mime text check (reference_mime in ('image/png','image/jpeg','image/webp')),
 actor text not null,
 state text not null default 'queued' check (state in ('queued','running','succeeded','failed')),
 receipt jsonb not null default '{}',
 lease uuid,
 lease_until timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 error text
);
alter table acrylic_auto.design_reviews enable row level security;
revoke all on acrylic_auto.design_reviews from public, anon, authenticated, service_role;
create index acrylic_design_reviews_task on acrylic_auto.design_reviews(task_id,created_at desc);
create unique index acrylic_design_reviews_pending on acrylic_auto.design_reviews(task_id)
 where state in ('queued','running');
create index acrylic_design_reviews_claim on acrylic_auto.design_reviews(created_at)
 where state in ('queued','running');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('acrylic-review-references','acrylic-review-references',false,8388608,array['image/png','image/jpeg','image/webp']);
insert into openai_control.modules(id,label,purpose,project_ref,function_name,source_version,model_source,default_models,enabled)
values ('acrylic-design-review','Edit Acrylic · Permintaan Admin','Edit versi design Acrylic apabila admin menghantar arahan.',
 'buivecgahhmrhlmfujgt','acrylic-design-review',1,'Model imej Acrylic sedia ada','[]',true);

create function acrylic_auto.review_candidates()
returns table(task_id text, title text, order_reference text, due_date text, storage_path text, attachment_id text)
language sql stable security invoker set search_path='' as $$
 select j.task_id,r->>'title',r->>'order_reference',r->>'due_date',j.data->>'storage_path',j.data->>'attachment_id'
 from jsonb_array_elements(public.icetak_acrylic_production_snapshot()->'rows') r
 join acrylic_auto.jobs j on j.task_id=r->>'task_id'
 where lower(trim(r->>'status')) in ('acrylic','review')
 and exists(select 1 from jsonb_array_elements_text(r->'jobs') m where lower(trim(m))='acrylic cake topper')
 and not exists(select 1 from jsonb_array_elements_text(r->'jobs') m where lower(trim(m))='artpaper')
 and j.state='completed' and nullif(j.data->>'attachment_id','') is not null
 and j.data->>'storage_path' ~ ('^'||j.task_id||'/[0-9a-f]{32}\.png$')
 and not exists(select 1 from acrylic_auto.design_reviews a where a.task_id=j.task_id and a.operation='approve' and a.state='succeeded');
$$;
revoke all on function acrylic_auto.review_candidates() from public,anon,authenticated,service_role;

create function public.icetak_acrylic_design_review(p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 tid text:=p_data->>'task_id';
 a acrylic_auto.design_reviews;
 v acrylic_auto.design_reviews;
 b record;
 rid uuid;
 v_patch jsonb;
begin
 if p_action='list' then
  return jsonb_build_object('ok',true,'items',coalesce((
   select jsonb_agg(jsonb_build_object('task_id',c.task_id,'title',c.title,'order_reference',c.order_reference,
    'state',last.state,'operation',last.operation,'error',last.error) order by nullif(c.due_date,'') nulls last,c.task_id)
   from acrylic_auto.review_candidates() c left join lateral
    (select d.state,d.operation,d.error from acrylic_auto.design_reviews d where d.task_id=c.task_id order by d.created_at desc limit 1) last on true
  ),'[]'::jsonb),'edit_enabled',coalesce((public.icetak_openai_access('acrylic-design-review')->>'allowed')::boolean,false));
 end if;

 if p_action='claim' then
  select * into a from acrylic_auto.design_reviews
   where state='queued' or (state='running' and lease_until<=now())
   order by (operation='approve') desc,created_at for update skip locked limit 1;
  if not found then return null;end if;
  update acrylic_auto.design_reviews set state='running',lease=gen_random_uuid(),lease_until=now()+interval '7 minutes'
   where id=a.id returning * into a;
  select data->>'storage_path' as storage_path,data->>'attachment_id' as attachment_id
    into b from acrylic_auto.jobs where task_id=a.task_id;
  return to_jsonb(a)||jsonb_build_object('original_path',b.storage_path,'original_attachment',b.attachment_id,
    'base_path',case when a.base_id is null then b.storage_path else 'review/'||a.task_id||'/'||a.base_id||'.png' end);
 end if;

 if p_action in ('reserve','state') then
  select * into a from acrylic_auto.design_reviews
   where id=(p_data->>'id')::uuid and lease=(p_data->>'lease')::uuid and lease_until>now() and state='running' for update;
  if not found then raise exception 'LEASE_LOST';end if;
  if p_action='reserve' then
   select daily_limit,model into b from acrylic_auto.settings where singleton for update;
   if not coalesce((public.icetak_openai_access('acrylic-design-review')->>'allowed')::boolean,false) then
    return jsonb_build_object('ok',false,'error','OPENAI_PAUSED');
   end if;
   if a.operation<>'edit' or a.receipt?'generation_started' then raise exception 'ALREADY_RESERVED';end if;
   if (select count(*) from acrylic_auto.calls where created_at>=date_trunc('day',now() at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur')>=b.daily_limit then
    return jsonb_build_object('ok',false,'error','DAILY_LIMIT');
   end if;
   insert into acrylic_auto.calls(task_id,source_token) values(a.task_id,a.id::text);
   update acrylic_auto.design_reviews set receipt=receipt||'{"generation_started":true}' where id=a.id;
   return jsonb_build_object('ok',true,'model',b.model);
  end if;
  v_patch:=coalesce(p_data->'receipt','{}'::jsonb);
  update acrylic_auto.design_reviews set receipt=receipt||v_patch,
   state=coalesce(p_data->>'state',state),error=p_data->>'error',
   lease=case when p_data->>'state' is null then lease end,
   lease_until=case when p_data->>'state' is null then lease_until end,
   finished_at=case when p_data->>'state' is not null then now() end
   where id=a.id;
  return '{"ok":true}'::jsonb;
 end if;

 if tid is null or tid !~ '^[A-Za-z0-9_-]{1,80}$' then raise exception 'INVALID_TASK';end if;
 if p_action in ('submit','retry') then
  perform pg_advisory_xact_lock(hashtextextended('acrylic-review:'||tid,0));
  rid:=(p_data->>'id')::uuid;
  select * into a from acrylic_auto.design_reviews where id=rid;
  if found then
   if a.task_id<>tid or (p_action='submit' and
    (a.base_id is distinct from (p_data->>'base_id')::uuid or a.operation<>p_data->>'operation'
     or a.note<>p_data->>'note' or a.reference_mime is distinct from p_data->>'reference_mime'
     or a.actor<>p_data->>'actor')) then raise exception 'REQUEST_CONFLICT';end if;
   if p_action='retry' and a.operation='approve' and a.state='failed' then
    if exists(select 1 from acrylic_auto.design_reviews d where d.task_id=tid and d.created_at>a.created_at) then raise exception 'VERSION_CHANGED';end if;
    update acrylic_auto.design_reviews set state='queued',lease=null,lease_until=null,error=null,finished_at=null where id=rid returning * into a;
   elsif p_action='retry' and a.operation<>'approve' then raise exception 'INVALID_REQUEST';
   end if;
   return jsonb_build_object('ok',true,'state',a.state);
  elsif p_action='retry' then raise exception 'INVALID_REQUEST';
  end if;
 end if;

 select * into b from acrylic_auto.review_candidates() c where c.task_id=tid;
 if not found then raise exception 'TASK_NOT_REVIEWABLE';end if;
 select * into a from acrylic_auto.design_reviews where task_id=tid order by created_at desc limit 1;
 select * into v from acrylic_auto.design_reviews where task_id=tid and operation='edit' and state='succeeded' order by created_at desc limit 1;
 if p_action='detail' then
  return jsonb_build_object('ok',true,'original_path',b.storage_path,'original_attachment',b.attachment_id,'selected',v.id,
   'action',case when a.id is not null then jsonb_build_object('id',a.id,'operation',a.operation,'state',a.state,'error',a.error,
     'release_started',(a.receipt?'status_started' or a.receipt?'comment_started' or a.receipt?'upload_started')) end,
   'versions',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'note',d.note,'created_at',d.finished_at)
    order by d.created_at) from acrylic_auto.design_reviews d where d.task_id=tid and d.operation='edit' and d.state='succeeded'),'[]'::jsonb));
 end if;
 if p_action<>'submit' then raise exception 'INVALID_ACTION';end if;
 if v.id is distinct from (p_data->>'base_id')::uuid then raise exception 'VERSION_CHANGED';end if;
 if a.state in ('queued','running') then raise exception 'TASK_BUSY';end if;
 if a.operation='approve' and a.state='failed' and (a.receipt?'status_started' or a.receipt?'comment_started' or a.receipt?'upload_started') then
  raise exception 'APPROVAL_RETRY_REQUIRED';
 end if;
 insert into acrylic_auto.design_reviews(id,task_id,operation,base_id,expected_task_updated,note,reference_mime,actor)
 values (rid,tid,p_data->>'operation',v.id,p_data->>'expected_task_updated',p_data->>'note',p_data->>'reference_mime',p_data->>'actor');
 return '{"ok":true,"state":"queued"}'::jsonb;
end $$;
revoke all on function public.icetak_acrylic_design_review(text,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_acrylic_design_review(text,jsonb) to service_role;

create function acrylic_auto.dispatch_design_review() returns void
language plpgsql security invoker set search_path='' as $$
declare token text;
begin
 if not exists(select 1 from acrylic_auto.design_reviews where state='queued' or (state='running' and lease_until<=now())) then return;end if;
 select setting_value into token from public.private_runtime_settings where setting_key='order_brief_worker_token';
 if nullif(token,'') is null then return;end if;
 perform net.http_post(url:='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/acrylic-design-review',
  headers:=jsonb_build_object('Content-Type','application/json','x-order-brief-token',token),body:='{"action":"run"}',timeout_milliseconds:=15000);
end $$;
revoke all on function acrylic_auto.dispatch_design_review() from public,anon,authenticated;
select cron.schedule('icetak-acrylic-design-review','* * * * *','select acrylic_auto.dispatch_design_review()');
