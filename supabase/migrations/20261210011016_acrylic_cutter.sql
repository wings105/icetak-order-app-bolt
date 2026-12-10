create schema acrylic_cutter;
revoke all on schema acrylic_cutter from public, anon, authenticated;
create table acrylic_cutter.control (
 singleton boolean primary key default true check(singleton),
 revision bigint not null default 0,
 lease uuid,
 lease_until timestamptz,
 basis text,
 selection text[],
 issues jsonb not null default '[]'
);
insert into acrylic_cutter.control default values;

create table acrylic_cutter.artwork (
 signature text primary key,
 task_id text not null,
 design jsonb,
 issue text,
 created_at timestamptz not null default now(),
 check ((design is null) <> (issue is null))
);
create index on acrylic_cutter.artwork(task_id);

create table acrylic_cutter.sheets (
 id uuid primary key default gen_random_uuid(),
 number bigint generated always as identity,
 version bigint not null,
 colour text not null,
 thickness numeric not null,
 state text not null default 'draft' check (state in ('draft','locked','cut','cancelled')),
 geometry jsonb not null,
 svg text not null,
 created_at timestamptz not null default now(),
 locked_at timestamptz,
 locked_by text,
 cut_at timestamptz,
 cut_by text,
 cancelled_at timestamptz,
 cancelled_by text,
 cancellation_reason text
);
create index on acrylic_cutter.sheets(state,number);
create table acrylic_cutter.units (
 sheet_id uuid not null references acrylic_cutter.sheets,
 task_id text not null,
 unit integer not null check (unit > 0),
 signature text not null,
 attachment_id text not null,
 order_reference text not null,
 width numeric not null,
 height numeric not null,
 quantity integer not null check (quantity >= unit),
 active boolean not null default true,
 primary key (sheet_id, task_id, unit)
);
create unique index acrylic_cutter_unit_active on acrylic_cutter.units(task_id,unit) where active;
create table acrylic_cutter.outbox (
 task_id text primary key,
 sheet_id uuid not null references acrylic_cutter.sheets,
 signature text not null,
 attachment_id text not null,
 actor text not null,
 request_id uuid not null default gen_random_uuid(),
 state text not null default 'pending' check (state in ('pending','syncing','failed','conflict','synced')),
 lease uuid,
 attempts integer not null default 0,
 next_at timestamptz not null default now(),
 error text
);
create index on acrylic_cutter.outbox(state,next_at);
alter table acrylic_cutter.control enable row level security;
alter table acrylic_cutter.artwork enable row level security;
alter table acrylic_cutter.sheets enable row level security;
alter table acrylic_cutter.units enable row level security;
alter table acrylic_cutter.outbox enable row level security;

create function acrylic_cutter.approval_stage(task jsonb) returns text
language sql immutable set search_path='' as $$
 select lower(trim(coalesce(o->>'name',o->>'label')))
 from jsonb_array_elements(case when jsonb_typeof(task->'custom_fields')='array' then task->'custom_fields' else '[]'::jsonb end) f
 cross join lateral jsonb_array_elements(case when jsonb_typeof(f#>'{type_config,options}')='array'
  then f#>'{type_config,options}' else '[]'::jsonb end) o
 where f->>'id'='01cec4ef-a30b-443d-a43a-9ab09835b78c'
 and coalesce(f#>>'{value,id}',f->>'value') in (o->>'id',o->>'orderindex')
 limit 1
$$;

create function acrylic_cutter.sources() returns jsonb
language sql stable set search_path='' as $$
with snapshot as (select public.icetak_acrylic_production_snapshot() data),
 settings as (
  select coalesce((select setting_value::jsonb from public.private_runtime_settings where setting_key='acrylic_cutter_config'),'{}') config
 ),
 rows as (
 select r, current_task.task, current_task.stage, version.attachment_id,
  asset.a->>'url' asset_url, (settings.config->'orders'->(r->>'task_id')) spec,
  concat_ws(':',version.approval_id,version.attachment_id) approval_version
 from snapshot cross join settings cross join lateral jsonb_array_elements(snapshot.data->'rows') r
 left join lateral (
  select src.task,acrylic_cutter.approval_stage(src.task) stage,e.task_updated_at,e.received_at
  from public.clickup_webhook_events e
  cross join lateral (select coalesce(e.raw_payload->'task',e.raw_payload#>'{data,task}',e.raw_payload->'current_task') task) src
  where e.task_id=r->>'task_id' and jsonb_typeof(src.task->'custom_fields')='array'
  order by e.task_updated_at desc nulls last,e.received_at desc limit 1
 ) current_task on true
 left join lateral (
  select d.receipt->>'attachment_id' attachment_id,d.id::text approval_id,d.finished_at
  from acrylic_auto.design_reviews d where d.task_id=r->>'task_id'
   and d.operation='approve' and d.state='succeeded' and nullif(d.receipt->>'attachment_id','') is not null
  order by d.finished_at desc nulls last limit 1
 ) receipt on true
 left join lateral (
  -- Bind an explicit approval change to the artwork captured with that event.
  -- A later attachment in a still-Approved task cannot become approved implicitly.
  select candidate.id attachment_id,e.event_key approval_id,e.received_at
  from public.clickup_webhook_events e
  cross join lateral (select coalesce(e.raw_payload->'task',e.raw_payload#>'{data,task}',e.raw_payload->'current_task') task) src
  cross join lateral (
   select count(*) total,min(a->>'id') id
   from jsonb_array_elements(case when jsonb_typeof(src.task->'attachments')='array' then src.task->'attachments' else '[]'::jsonb end) a
   where coalesce(a->>'deleted','false')<>'true' and coalesce(a->>'is_deleted','false')<>'true'
   and nullif(a->>'id','') is not null and (a->>'url') ~* '\.(png|jpe?g)(\?|$)'
  ) candidate
  where current_task.stage='approved' and e.task_id=r->>'task_id' and e.task_updated_at<=current_task.task_updated_at
   and exists (
    select 1 from public.clickup_webhook_events before_approval
    cross join lateral (select coalesce(before_approval.raw_payload->'task',before_approval.raw_payload#>'{data,task}',before_approval.raw_payload->'current_task') task) previous
    where before_approval.task_id=e.task_id and before_approval.task_updated_at<e.task_updated_at
     and jsonb_typeof(previous.task->'custom_fields')='array' and acrylic_cutter.approval_stage(previous.task) is distinct from 'approved'
   )
   and e.task_updated_at > coalesce((
    select max(n.task_updated_at) from public.clickup_webhook_events n
    cross join lateral (select coalesce(n.raw_payload->'task',n.raw_payload#>'{data,task}',n.raw_payload->'current_task') task) nt
    where n.task_id=e.task_id and n.task_updated_at<current_task.task_updated_at
      and jsonb_typeof(nt.task->'custom_fields')='array' and acrylic_cutter.approval_stage(nt.task) is distinct from 'approved'
   ),'-infinity'::timestamptz)
   and acrylic_cutter.approval_stage(src.task)='approved'
  order by e.task_updated_at,e.received_at limit 1
 ) captured on true
 left join lateral (
  select case
    when current_task.stage is not null and current_task.stage not in ('approved','ai designed gpt') then null
    when current_task.stage='approved' and nullif(settings.config#>>array['orders',r->>'task_id','approval_revision'],'')=current_task.task->>'date_updated'
     then settings.config#>>array['orders',r->>'task_id','attachment_id']
    when current_task.stage='approved' and captured.received_at>coalesce(receipt.finished_at,'-infinity'::timestamptz)
      then captured.attachment_id
    else receipt.attachment_id end attachment_id,
   case when current_task.stage='approved' and nullif(settings.config#>>array['orders',r->>'task_id','approval_revision'],'')=current_task.task->>'date_updated'
     then 'confirmed:'||(current_task.task->>'date_updated')
     when current_task.stage='approved' and captured.received_at>coalesce(receipt.finished_at,'-infinity'::timestamptz)
     then captured.approval_id else receipt.approval_id end approval_id
 ) version on true
 left join lateral (
  select a from jsonb_array_elements(r->'attachments') a
  where a->>'id'=version.attachment_id and coalesce(a->>'deleted','false')<>'true'
    and coalesce(a->>'is_deleted','false')<>'true' and coalesce(a->>'hidden','false')<>'true'
  limit 1
 ) asset on true
 where lower(trim(r->>'status'))='cake topper - printing'
  and exists (select 1 from jsonb_array_elements_text(r->'jobs') m where lower(trim(m))='acrylic cake topper')
  and not exists (select 1 from jsonb_array_elements_text(r->'jobs') m where lower(trim(m))='artpaper')
 )
 select jsonb_build_object(
 'enabled',coalesce(settings.config->'enabled','false'::jsonb),'profiles',coalesce(settings.config->'profiles','{}'::jsonb),
 'truncated',coalesce(snapshot.data->'truncated','false'::jsonb),
 'rows',coalesce((select jsonb_agg(jsonb_build_object('row',r-'attachments'-'comment_images'-'autobrief',
  'stage',stage,'urgent',coalesce(task#>>'{priority,priority}'='urgent',false),'attachment_id',attachment_id,'asset_url',asset_url,
  'clickup_revision',task->>'date_updated',
  'spec',case when spec->>'attachment_id'=attachment_id then spec end,
  'signature',md5(jsonb_build_array(r-'attachments'-'comment_images'-'autobrief'-'updated_at'-'due_date',
     approval_version,asset_url is not null,spec,settings.config->'profiles')::text)
  ) order by r->>'task_id') from rows),'[]'::jsonb))
 from settings cross join snapshot
$$;

create function public.icetak_acrylic_cutter(p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 c acrylic_cutter.control;
 sh acrylic_cutter.sheets;
 job acrylic_cutter.outbox;
 src jsonb;
 entry jsonb;
 u jsonb;
 expected uuid := (p_data->>'lease')::uuid;
 sheet uuid := (p_data->>'sheet_id')::uuid;
 actor text := p_data->>'actor';
begin
 if p_action='list' then
  return jsonb_build_object('ok',true,'enabled',coalesce((select (setting_value::jsonb)->'enabled' from public.private_runtime_settings
   where setting_key='acrylic_cutter_config'),'false'::jsonb),
   'issues',(select issues from acrylic_cutter.control),
   'sheets',coalesce((select jsonb_agg(to_jsonb(s)-'svg'-'geometry'||jsonb_build_object(
    'orders',(select jsonb_agg(x order by x.task_id) from (
     select task_id,order_reference,count(*) quantity,max(quantity) order_quantity,
      (select count(*) from acrylic_cutter.units all_u join acrylic_cutter.sheets all_s on all_s.id=all_u.sheet_id
       where all_u.task_id=current_u.task_id and all_u.active and all_s.state='cut') cut_quantity
     from acrylic_cutter.units current_u where sheet_id=s.id group by task_id,order_reference
    ) x),
    'sync',coalesce((select jsonb_agg(jsonb_build_object('task_id',o.task_id,'state',o.state,'error',o.error) order by o.task_id)
     from acrylic_cutter.outbox o where exists(select 1 from acrylic_cutter.units a where a.sheet_id=s.id and a.task_id=o.task_id)),'[]'::jsonb)
   ) order by s.number) from acrylic_cutter.sheets s
   where s.state in ('locked','draft') or (s.state='cut' and (s.cut_at>now()-interval '7 days' or exists(
    select 1 from acrylic_cutter.outbox o where o.sheet_id=s.id and o.state<>'synced')))),'[]'::jsonb));
 end if;

 -- All allocation transitions share this row lock. It also fences expired workers.
 select * into c from acrylic_cutter.control for update;
 if p_action='claim_plan' then
  if c.lease_until>now() then return null; end if;
  src:=acrylic_cutter.sources();
  if src->'enabled'<>'true'::jsonb or src->'truncated'='true'::jsonb then return null; end if;
  update acrylic_cutter.control set lease=gen_random_uuid(),lease_until=now()+interval '3 minutes' returning * into c;
  return src||jsonb_build_object('lease',c.lease,'revision',c.revision,'basis',c.basis,'selection',c.selection,
   'allocated',coalesce((select jsonb_agg(jsonb_build_array(a.task_id,a.unit,a.signature,s.state) order by a.task_id,a.unit) from acrylic_cutter.units a
    join acrylic_cutter.sheets s on s.id=a.sheet_id where a.active and s.state in ('locked','cut')),'[]'),
   'cache',coalesce((select jsonb_object_agg(a.signature,jsonb_build_object('design',a.design,'issue',a.issue))
    from acrylic_cutter.artwork a where a.signature in (select b->>'signature' from jsonb_array_elements(src->'rows') b)),'{}'));
 end if;
 if p_action in ('cache','save_plan','release') then
  if c.lease is distinct from expected or not coalesce(c.lease_until>now(),false) then raise exception 'PLAN_CHANGED'; end if;
  if p_action='cache' then
   insert into acrylic_cutter.artwork(signature,task_id,design,issue)
    values(p_data->>'signature',p_data->>'task_id',nullif(p_data->'design','null'),p_data->>'issue') on conflict do nothing;
  elsif p_action='save_plan' then
   if c.revision<>(p_data->>'revision')::bigint then raise exception 'PLAN_CHANGED'; end if;
   src:=acrylic_cutter.sources();
   if src->'enabled'<>'true'::jsonb or src->'truncated'='true'::jsonb or
    (select coalesce(jsonb_agg(r->'signature'),'[]') from jsonb_array_elements(src->'rows') r)<>p_data->'signatures'
    then raise exception 'PLAN_CHANGED'; end if;
   if c.basis is distinct from p_data->>'basis' then
    update acrylic_cutter.units set active=false where active and sheet_id in (select id from acrylic_cutter.sheets where state='draft');
    update acrylic_cutter.sheets set state='cancelled',cancelled_at=now(),cancelled_by='Roi',cancellation_reason='Plan dikemas kini' where state='draft';
    for entry in select value from jsonb_array_elements(p_data->'sheets') loop
     insert into acrylic_cutter.sheets(version,colour,thickness,geometry,svg)
      values(c.revision+1,entry->>'colour',(entry->>'thickness')::numeric,entry->'geometry',entry->>'svg') returning id into sheet;
     for u in select value from jsonb_array_elements(entry->'units') loop
      insert into acrylic_cutter.units(sheet_id,task_id,unit,signature,attachment_id,order_reference,width,height,quantity)
       values(sheet,u->>'task_id',(u->>'unit')::int,u->>'signature',u->>'attachment_id',u->>'order',
        (u->>'width')::numeric,(u->>'height')::numeric,(u->>'quantity')::int);
     end loop;
    end loop;
   end if;
   update acrylic_cutter.control set basis=p_data->>'basis',issues=p_data->'issues',
    revision=revision+1,lease=null,lease_until=null;
  else
   update acrylic_cutter.control set lease=null,lease_until=null;
  end if;
  return '{"ok":true}';
 end if;

 if p_action='claim_sync' then
  if not exists(select 1 from public.private_runtime_settings where setting_key='acrylic_cutter_config'
    and (setting_value::jsonb)->'enabled'='true'::jsonb) then return null; end if;
  select * into job from acrylic_cutter.outbox where state in ('pending','failed','syncing')
   and next_at<=now() order by next_at,task_id for update skip locked limit 1;
  if not found then return null; end if;
  update acrylic_cutter.outbox set state='syncing',attempts=attempts+1,lease=gen_random_uuid(),next_at=now()+interval '3 minutes'
   where task_id=job.task_id returning * into job;
  src:=acrylic_cutter.sources();
  return to_jsonb(job)||jsonb_build_object(
   'clickup_revision',(select r->>'clickup_revision' from jsonb_array_elements(src->'rows') r
     where r#>>'{row,task_id}'=job.task_id),
   'current',exists(select 1 from jsonb_array_elements(src->'rows') r
     where r#>>'{row,task_id}'=job.task_id and r->>'signature'=job.signature),
   'other_work',exists(
     select 1 from jsonb_array_elements(src->'rows') r
     cross join lateral jsonb_array_elements_text(r#>'{row,jobs}') work
     where r#>>'{row,task_id}'=job.task_id and lower(work) ~ 'artpaper|edible|wafer|glossy'
    ) or exists(
     select 1 from public.ai_clickup_work_snapshots w
     join public.production_components pc on pc.clickup_task_id=w.task_id
     where w.task_id=job.task_id and w.component_id is distinct from pc.id
       and lower(coalesce(pc.clickup_status,'')) not in ('print alamat','complete','completed','closed')
    ));
 end if;
 if p_action='sync_result' then
  update acrylic_cutter.outbox set lease=null,state=p_data->>'state',error=p_data->>'error',
   next_at=now()+least(attempts,12)*interval '5 minutes',
   request_id=case when p_data->'renew'='true' then gen_random_uuid() else request_id end
   where task_id=p_data->>'task_id' and state='syncing' and lease=expected;
  return jsonb_build_object('ok',found);
 end if;

 if nullif(actor,'') is null then raise exception 'ACTOR_REQUIRED'; end if;
 src:=acrylic_cutter.sources();
 if src->'enabled'<>'true'::jsonb then raise exception 'CUTTER_PAUSED'; end if;
 if p_action='arrange' then
  if jsonb_typeof(p_data->'tasks')<>'array' or jsonb_array_length(p_data->'tasks')>50 then raise exception 'INVALID_SELECTION'; end if;
  if exists(select 1 from jsonb_array_elements_text(p_data->'tasks') id where not exists(
   select 1 from jsonb_array_elements(src->'rows') r where r#>>'{row,task_id}'=id)) then raise exception 'SOURCE_CHANGED'; end if;
  update acrylic_cutter.control set selection=array(select distinct value from jsonb_array_elements_text(p_data->'tasks')),
   revision=revision+1,basis=null;
  return '{"ok":true}';
 end if;
 select * into sh from acrylic_cutter.sheets where id=sheet for update;
 if not found or sh.state='cancelled' then raise exception 'SHEET_REPLACED'; end if;
 if (p_data->>'version')::bigint is distinct from sh.version then raise exception 'SHEET_REPLACED'; end if;
 if p_action='preview' then return jsonb_build_object('ok',true,'geometry',sh.geometry); end if;
 if p_action='cancel' then
  if sh.state='cut' or length(trim(coalesce(p_data->>'reason',''))) not between 3 and 300 then raise exception 'INVALID_CANCEL'; end if;
  update acrylic_cutter.units set active=false where sheet_id=sheet;
  update acrylic_cutter.sheets set state='cancelled',cancelled_at=now(),cancelled_by=actor,cancellation_reason=p_data->>'reason' where id=sheet;
  update acrylic_cutter.control set revision=revision+1,basis=null;
  return '{"ok":true}';
 end if;
 if p_action='complete' and sh.state='cut' then return '{"ok":true,"replayed":true}'; end if;
 if p_action='download' and sh.state in ('locked','cut') then
  return jsonb_build_object('ok',true,'svg',sh.svg,'number',sh.number);
 end if;
 if src->'truncated'='true'::jsonb or exists (
  select 1 from acrylic_cutter.units a where a.sheet_id=sheet and not exists(
   select 1 from jsonb_array_elements(src->'rows') r where r#>>'{row,task_id}'=a.task_id and r->>'signature'=a.signature)
 ) then raise exception 'SOURCE_CHANGED'; end if;
 if p_action='download' and sh.state='draft' then
  update acrylic_cutter.sheets set state='locked',locked_by=actor,locked_at=now() where id=sheet;
  update acrylic_cutter.control set revision=revision+1;
  return jsonb_build_object('ok',true,'svg',sh.svg,'number',sh.number);
 end if;
 if p_action='complete' and sh.state='locked' then
  update acrylic_cutter.sheets set state='cut',cut_by=actor,cut_at=now() where id=sheet;
  insert into acrylic_cutter.outbox(task_id,sheet_id,signature,attachment_id,actor)
   select a.task_id,sheet,a.signature,a.attachment_id,actor from acrylic_cutter.units a
   where a.sheet_id=sheet
   and a.quantity=(select count(*) from acrylic_cutter.units b join acrylic_cutter.sheets s on s.id=b.sheet_id
    where b.task_id=a.task_id and b.active and b.signature=a.signature and s.state='cut')
   group by a.task_id,a.signature,a.attachment_id on conflict do nothing;
  return '{"ok":true}';
 end if;
 raise exception 'INVALID_ACTION';
end
$$;
revoke all on function public.icetak_acrylic_cutter(text,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_acrylic_cutter(text,jsonb) to service_role;

create function acrylic_cutter.dispatch() returns void
language plpgsql set search_path='' as $$
declare token text;
begin
 if not exists(select 1 from public.private_runtime_settings where setting_key='acrylic_cutter_config'
    and (setting_value::jsonb)->'enabled'='true'::jsonb) then return; end if;
 select setting_value into token from public.private_runtime_settings where setting_key='order_brief_worker_token';
 if nullif(token,'') is null then return; end if;
 perform net.http_post(url:='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/acrylic-cutter',
  headers:=jsonb_build_object('Content-Type','application/json','x-order-brief-token',token),
  body:='{"action":"run"}',timeout_milliseconds:=10000);
end
$$;
revoke all on function acrylic_cutter.dispatch() from public,anon,authenticated;
select cron.schedule('icetak-acrylic-cutter','* * * * *','select acrylic_cutter.dispatch()');
