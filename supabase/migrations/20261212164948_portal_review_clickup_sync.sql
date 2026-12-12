create table public.portal_artwork_review_sync (
  review_id uuid primary key references public.artwork_reviews(id) on delete cascade,
  task_id text not null,
  state text not null default 'queued' check (state in ('queued','running','synced','superseded','attention')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  comment_id text,
  error_code text,
  updated_at timestamptz not null default now()
);
alter table public.portal_artwork_review_sync enable row level security;
revoke all on public.portal_artwork_review_sync from public, anon, authenticated;
grant select, insert, update on public.portal_artwork_review_sync to service_role;
create index portal_artwork_review_sync_ready on public.portal_artwork_review_sync(next_attempt_at)
  where state in ('queued','running');
create unique index portal_artwork_review_sync_one_running on public.portal_artwork_review_sync(task_id)
  where state='running';

create function public.icetak_portal_review_preview_key(p_url text)
returns text language sql immutable set search_path='' as $$
  select case when coalesce(p_url,'') ~* '^https://(attachments\.clickup\.com|[a-z0-9.-]+\.clickup-attachments\.com)/'
  then coalesce(lower(substring(split_part(p_url,'?',1) from '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}')),p_url)
  else p_url end;
$$;

create function public.icetak_queue_portal_review(p_review_id uuid)
returns boolean language plpgsql set search_path='' as $$
begin
  insert into public.portal_artwork_review_sync(review_id,task_id)
  select a.id,c.clickup_task_id from public.artwork_reviews a
  join public.production_components c on c.id=a.component_id and c.order_id=a.order_id
  where a.id=p_review_id and a.status in ('approved','edit_requested') and c.review_required
    and c.clickup_task_id ~ '^[a-zA-Z0-9_-]{1,80}$' and lower(trim(c.clickup_status))='review'
    and nullif(a.preview_url,'') is not null
    and public.icetak_portal_review_preview_key(a.preview_url)=public.icetak_portal_review_preview_key(c.preview_url)
    and not exists (
      select 1 from public.artwork_reviews newer where newer.component_id=c.id and newer.order_id=a.order_id
        and (newer.created_at,newer.id)>(a.created_at,a.id)
    )
  on conflict (review_id) do nothing;
  return found;
end $$;

create function public.icetak_submit_portal_review(
  p_order_id uuid, p_component_id uuid, p_request_edit boolean, p_comment text, p_preview_version text default null
)
returns uuid language plpgsql set search_path='' as $$
declare
  o public.orders%rowtype;
  c public.production_components%rowtype;
  previous public.artwork_reviews%rowtype;
  review_id uuid;
  decision text:=case when p_request_edit then 'edit_requested' else 'approved' end;
  wording text:=case when p_request_edit then btrim(coalesce(p_comment,'')) else '' end;
  preview_key text;
  decided_at timestamptz;
  siblings_approved boolean;
  pending boolean;
begin
  select * into o from public.orders where id=p_order_id for update;
  if not found then raise exception 'Order tidak ditemui'; end if;
  select * into c from public.production_components where id=p_component_id and order_id=o.id for update;
  if not found or not coalesce(c.review_required,false) or nullif(c.preview_url,'') is null then
    raise exception 'Design preview belum tersedia';
  end if;
  if coalesce(o.status,'') ~* 'cancel|complete|shipped|delivered|collected'
     or coalesce(o.fulfillment_stage,'') in ('shipped','delivered','completed','cancelled','collected') then
    raise exception 'Order ini sudah ditutup';
  end if;
  if p_request_edit and (wording='' or char_length(wording)>4000) then
    raise exception 'Masukkan arahan perubahan sehingga 4000 aksara';
  end if;
  preview_key:=public.icetak_portal_review_preview_key(c.preview_url);
  if nullif(p_preview_version,'') is not null and p_preview_version is distinct from preview_key then
    raise exception 'Preview sudah berubah. Refresh dan semak gambar terbaru.';
  end if;
  select * into previous from public.artwork_reviews
  where order_id=o.id and component_id=c.id order by created_at desc,id desc limit 1;
  if found and public.icetak_portal_review_preview_key(previous.preview_url)=preview_key
     and previous.status=decision and btrim(coalesce(previous.comment,''))=wording then
    return previous.id;
  end if;
  if nullif(c.clickup_task_id,'') is not null and lower(trim(coalesce(c.clickup_status,'')))<>'review' then
    raise exception 'Task tidak sedang dalam semakan pelanggan';
  end if;
  decided_at:=clock_timestamp();
  insert into public.artwork_reviews(order_id,component_id,customer_id,status,comment,preview_url,approved_at,requested_edit_at,created_at)
  values(o.id,c.id,o.customer_id,decision,wording,c.preview_url,
    case when not p_request_edit then decided_at end,case when p_request_edit then decided_at end,decided_at)
  returning id into review_id;
  perform public.icetak_queue_portal_review(review_id);

  update public.production_components set workflow=case when p_request_edit then 'Design Editing' else 'Approved' end,
    review_status=decision,updated_at=decided_at where id=c.id;
  select not exists(select 1 from public.production_components s where s.order_id=o.id and s.order_item_id=c.order_item_id
    and s.id<>c.id and s.review_required and coalesce(s.review_status,'')<>'approved') into siblings_approved;
  update public.order_items set workflow=case when p_request_edit then 'Design Editing'
    when siblings_approved then 'Approved' else 'Waiting Review' end,updated_at=decided_at where id=c.order_item_id;
  select exists(select 1 from public.production_components s where s.order_id=o.id and s.id<>c.id
    and s.review_required and coalesce(s.review_status,'')<>'approved') into pending;
  update public.orders set status=case when p_request_edit then 'Design Revision Requested'
    when pending then 'Waiting Design Review' else 'Design Approved' end,
    admin_status=case when p_request_edit then 'Customer Requested Edit'
    when pending then 'Waiting Customer Review' else 'Design Approved' end,tab='progress',updated_at=decided_at where id=o.id;
  return review_id;
end $$;

create function public.icetak_claim_portal_review()
returns setof public.portal_artwork_review_sync language sql set search_path='' as $$
  with candidate as (
    select q.review_id from public.portal_artwork_review_sync q
    where q.next_attempt_at<=now() and (q.state='queued' or q.state='running' and q.lease_until<=now())
      and not exists(select 1 from public.portal_artwork_review_sync active
        where active.task_id=q.task_id and active.review_id<>q.review_id and active.state='running')
    order by q.next_attempt_at,q.review_id limit 1 for update skip locked
  )
  update public.portal_artwork_review_sync q set state='running',attempts=q.attempts+1,
    lease_until=now()+interval '90 seconds',updated_at=now()
  from candidate where q.review_id=candidate.review_id returning q.*;
$$;

create function public.icetak_portal_review_context(p_review_id uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'task_id',q.task_id,'order_no',o.order_no,'decision',a.status,'comment',a.comment,'decided_at',a.created_at,
    'preview_key',public.icetak_portal_review_preview_key(a.preview_url),
    'is_current',coalesce(c.clickup_task_id=q.task_id and c.review_required
      and coalesce(o.status,'') !~* 'cancel|complete|shipped|delivered|collected'
      and coalesce(o.fulfillment_stage,'') not in ('shipped','delivered','completed','cancelled','collected')
      and public.icetak_portal_review_preview_key(a.preview_url)=public.icetak_portal_review_preview_key(c.preview_url)
      and not exists(select 1 from public.artwork_reviews newer where newer.component_id=c.id and newer.order_id=a.order_id
        and (newer.created_at,newer.id)>(a.created_at,a.id))
      and not exists(select 1 from public.production_components other where other.clickup_task_id=q.task_id and other.id<>c.id),false)
  )
  from public.portal_artwork_review_sync q join public.artwork_reviews a on a.id=q.review_id
  join public.production_components c on c.id=a.component_id and c.order_id=a.order_id
  join public.orders o on o.id=a.order_id
  where q.review_id=p_review_id;
$$;

create function public.icetak_finish_portal_review(p_review_id uuid,p_lease_until timestamptz,p_comment_id text)
returns boolean language plpgsql set search_path='' as $$
declare repaired_task text;
begin
  update public.portal_artwork_review_sync set state='synced',lease_until=null,comment_id=p_comment_id,
    error_code=null,updated_at=now() where review_id=p_review_id and state='running' and lease_until=p_lease_until
    returning task_id into repaired_task;
  if not found then return false; end if;
  update public.customer_design_review_jobs j set state=case when a.status='approved' then 'approved' else 'revision' end,
    reason='resolved_in_order_portal',resolved_at=clock_timestamp(),lease_until=null,updated_at=now()
  from public.artwork_reviews a join public.orders o on o.id=a.order_id
  where a.id=p_review_id and j.task_id=repaired_task and j.order_reference=o.order_no
    and j.state in ('delivery','waiting','attention') and j.sent_at<=a.created_at
    and lower(split_part(j.attachment_id,'.',1))=public.icetak_portal_review_preview_key(a.preview_url);
  return true;
end $$;

create function public.icetak_dispatch_portal_review()
returns void language plpgsql set search_path='' as $$
declare token text;
begin
  if not exists (select 1 from public.portal_artwork_review_sync
      where next_attempt_at<=now() and (state='queued' or state='running' and lease_until<=now())) then return; end if;
  select setting_value into token from public.private_runtime_settings where setting_key='order_brief_worker_token';
  if nullif(token,'') is null then return; end if;
  perform net.http_post(url:='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/api/internal/process-portal-review',
    headers:=jsonb_build_object('Content-Type','application/json','x-order-brief-token',token),
    body:='{}',timeout_milliseconds:=75000);
end $$;

revoke all on function public.icetak_portal_review_preview_key(text), public.icetak_queue_portal_review(uuid),
  public.icetak_submit_portal_review(uuid,uuid,boolean,text,text), public.icetak_claim_portal_review(),
  public.icetak_portal_review_context(uuid), public.icetak_finish_portal_review(uuid,timestamptz,text),
  public.icetak_dispatch_portal_review() from public, anon, authenticated;
grant execute on function public.icetak_portal_review_preview_key(text), public.icetak_queue_portal_review(uuid),
  public.icetak_submit_portal_review(uuid,uuid,boolean,text,text), public.icetak_claim_portal_review(),
  public.icetak_portal_review_context(uuid), public.icetak_finish_portal_review(uuid,timestamptz,text) to service_role;
select cron.schedule('icetak-portal-review-clickup','15 seconds','select public.icetak_dispatch_portal_review()');
