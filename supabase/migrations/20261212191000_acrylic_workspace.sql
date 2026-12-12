create or replace function acrylic_auto.review_clickup_candidates()
returns table(task_id text,title text,order_reference text,due_date text,updated_at text,
 expected_task_updated text,storage_path text,attachment_id text,legacy_attachment text,
 image_url text,original_url text)
language sql stable security invoker set search_path='' as $$
 select w.task_id,r->>'title',coalesce(nullif(o.order_no,''),r->>'order_reference'),r->>'due_date',r->>'updated_at',
   (extract(epoch from w.source_updated_at)*1000)::bigint::text,
   case when j.data->>'attachment_id'=asset.a->>'id'
    and j.data->>'storage_path' ~ ('^'||w.task_id||'/[0-9a-f]{32}\.png$') then j.data->>'storage_path' end,
   asset.a->>'id',j.data->>'attachment_id',
   coalesce(nullif(asset.a->>'thumbnail_large',''),asset.a->>'url'),asset.a->>'url'
 from jsonb_array_elements(public.icetak_acrylic_production_snapshot()->'rows') r
 join public.ai_clickup_work_snapshots w on w.task_id=r->>'task_id'
 left join public.orders o on o.id=w.order_id and w.marketplace_order_id is null and w.mapping_status='webapp_id'
 left join acrylic_auto.jobs j on j.task_id=w.task_id and j.state='completed'
 left join lateral (
  select a
  from jsonb_array_elements(r->'attachments') a
  where nullif(a->>'id','') is not null
    and coalesce(a->>'title',a->>'name','') !~* '^REVIEW-REF-' and coalesce(a->>'deleted','false')<>'true'
    and coalesce(a->>'is_deleted','false')<>'true' and coalesce(a->>'hidden','false')<>'true'
    and a->>'url' ~ '^https://(attachments\.clickup\.com|[a-zA-Z0-9.-]+\.clickup-attachments\.com)/'
    and (lower(coalesce(a->>'mimetype','')) in ('image/png','image/jpeg','image/webp')
     or lower(coalesce(a->>'extension','')) in ('png','jpg','jpeg','webp')
     or (a->>'url') ~* '\.(png|jpe?g|webp)(\?|$)')
  order by exists(select 1 from jsonb_array_elements(r->'comment_images') c
    where c->>'id'=a->>'id' or c->>'url'=a->>'url') desc,
    case when (a->>'date') ~ '^\d{1,16}$' then (a->>'date')::bigint else 0 end desc,
    a->>'id' desc
  limit 1
 ) asset on true
 where lower(trim(r->>'status')) in ('acrylic','review','cake topper - printing')
   and exists(select 1 from jsonb_array_elements_text(r->'jobs') m where lower(trim(m))='acrylic cake topper')
   and not exists(select 1 from jsonb_array_elements_text(r->'jobs') m where lower(trim(m))='artpaper')
;
$$;
revoke all on function acrylic_auto.review_clickup_candidates() from public,anon,authenticated,service_role;

create or replace function public.icetak_acrylic_design_review(p_action text,p_data jsonb default '{}')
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
    'due_at',case when c.due_date ~ '^\d{10,16}$' then to_timestamp(c.due_date::numeric/1000) end,
    'updated_at',c.updated_at,'status',lower(trim(w.clickup_status)),'image_url',c.image_url,'original_url',c.original_url,
    'state',last.state,'operation',last.operation,'error',last.error) order by nullif(c.due_date,'') nulls last,c.task_id)
   from acrylic_auto.review_clickup_candidates() c
   join public.ai_clickup_work_snapshots w on w.task_id=c.task_id
   left join lateral
    (select d.state,d.operation,d.error from acrylic_auto.design_reviews d where d.task_id=c.task_id order by d.created_at desc limit 1) last on true
  ),'[]'::jsonb),'edit_enabled',coalesce((public.icetak_openai_access('acrylic-design-review')->>'allowed')::boolean,false));
 end if;

 if p_action='claim' then
  select * into a from acrylic_auto.design_reviews
   where (p_data->>'id' is null or id=(p_data->>'id')::uuid)
    and (state='queued' or (state='running' and lease_until<=now()))
   order by (operation='approve') desc,created_at for update skip locked limit 1;
  if not found then return null;end if;
  update acrylic_auto.design_reviews set state='running',lease=gen_random_uuid(),lease_until=now()+interval '7 minutes'
   where id=a.id returning * into a;
  select data->>'storage_path' as storage_path,data->>'attachment_id' as attachment_id
    into b from acrylic_auto.jobs where task_id=a.task_id;
  return to_jsonb(a)||jsonb_build_object('original_path',case when a.source_attachment_id is null then b.storage_path else a.source_storage_path end,
    'original_attachment',coalesce(a.source_attachment_id,b.attachment_id),
    'base_path',case when a.base_id is null then case when a.source_attachment_id is null then b.storage_path else a.source_storage_path end else 'review/'||a.task_id||'/'||a.base_id||'.png' end);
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
    (a.base_id is distinct from (p_data->>'base_id')::uuid
     or (a.source_attachment_id is not null and a.source_attachment_id is distinct from p_data->>'source_attachment_id')
     or a.operation<>p_data->>'operation'
     or a.note<>p_data->>'note' or a.reference_mime is distinct from p_data->>'reference_mime'
     or a.actor<>p_data->>'actor')) then raise exception 'REQUEST_CONFLICT';end if;
   if p_action='retry' and a.operation in ('approve','manual') and a.state='failed' then
    if exists(select 1 from acrylic_auto.design_reviews d where d.task_id=tid and d.created_at>a.created_at) then raise exception 'VERSION_CHANGED';end if;
    update acrylic_auto.design_reviews set state='queued',lease=null,lease_until=null,error=null,finished_at=null where id=rid returning * into a;
   elsif p_action='retry' and a.operation not in ('approve','manual') then raise exception 'INVALID_REQUEST';
   end if;
   return jsonb_build_object('ok',true,'state',a.state);
  elsif p_action='retry' then raise exception 'INVALID_REQUEST';
  end if;
 end if;

 select * into b from acrylic_auto.review_clickup_candidates() c where c.task_id=tid;
 if not found then raise exception 'TASK_NOT_REVIEWABLE';end if;
 select * into a from acrylic_auto.design_reviews where task_id=tid order by created_at desc limit 1;
 select * into v from acrylic_auto.design_reviews where task_id=tid and operation='edit' and state='succeeded'
  and coalesce(source_attachment_id,b.legacy_attachment)=b.attachment_id order by created_at desc limit 1;
 if p_action='detail' then
  return jsonb_build_object('ok',true,'original_path',b.storage_path,'original_attachment',b.attachment_id,'selected',v.id,
   'updated_at',b.expected_task_updated,'image_url',b.image_url,'original_url',b.original_url,
   'action',case when a.id is not null then jsonb_build_object('id',a.id,'operation',a.operation,'state',a.state,'error',a.error,'attachment_id',a.receipt->>'attachment_id',
     'release_started',(a.receipt?'status_started' or a.receipt?'comment_started' or a.receipt?'upload_started')) end,
   'versions',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'note',d.note,'created_at',d.finished_at)
    order by d.created_at) from acrylic_auto.design_reviews d where d.task_id=tid and d.operation='edit' and d.state='succeeded'
    and coalesce(d.source_attachment_id,b.legacy_attachment)=b.attachment_id),'[]'::jsonb));
 end if;
 if p_action<>'submit' then raise exception 'INVALID_ACTION';end if;
 if not exists(select 1 from public.ai_clickup_work_snapshots w where w.task_id=tid and lower(trim(w.clickup_status)) in ('acrylic','review')) then
  raise exception 'TASK_NOT_REVIEWABLE';
 end if;
 if b.attachment_id is null and p_data->>'operation'<>'manual' then raise exception 'ATTACHMENT_MISSING';end if;
 if b.attachment_id is distinct from nullif(p_data->>'source_attachment_id','')
   or b.expected_task_updated is distinct from p_data->>'expected_task_updated' then raise exception 'TASK_CHANGED';end if;
 if v.id is distinct from (p_data->>'base_id')::uuid then raise exception 'VERSION_CHANGED';end if;
 if a.state in ('queued','running') then raise exception 'TASK_BUSY';end if;
 if a.operation in ('approve','manual') and a.state='failed' and (a.receipt?'status_started' or a.receipt?'comment_started' or a.receipt?'upload_started') then
  raise exception 'APPROVAL_RETRY_REQUIRED';
 end if;
 insert into acrylic_auto.design_reviews(id,task_id,operation,base_id,expected_task_updated,note,reference_mime,actor,source_attachment_id,source_storage_path)
 values (rid,tid,p_data->>'operation',v.id,b.expected_task_updated,p_data->>'note',p_data->>'reference_mime',p_data->>'actor',b.attachment_id,b.storage_path);
 return '{"ok":true,"state":"queued"}'::jsonb;
end $$;
revoke all on function public.icetak_acrylic_design_review(text,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_acrylic_design_review(text,jsonb) to service_role;

